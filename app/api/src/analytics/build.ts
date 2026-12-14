import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { randomUUID } from "node:crypto";

import { DuckDBInstance } from "@duckdb/node-api";

import { paths } from "../config.js";
import { CATEGORY_CATALOG } from "./categoryCatalog.js";
import {
  type Region,
  UFS_BY_REGION,
  toAgeBand,
  toSelGroup,
} from "../entities/Panelists/index.js";
import { toProductCode } from "../entities/Products/index.js";
import { inject } from "../injectors/index.js";
import { normalizeInvoice } from "../steps/normalize.js";
import { STATE_ABBREVIATION_MAP } from "../steps/routing.js";

type Obj = Record<string, unknown>;

const asObject = (value: unknown): Obj =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};

// "1302603 - Manaus" or "SAO PAULO" -> "MANAUS", the same shape BrasilAPI answers.
const toCityName = (name: unknown) =>
  typeof name === "string" && name.trim()
    ? name
        .split(" - ")
        .at(-1)!
        .trim()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toUpperCase()
    : null;

// Only when the store has no COMPANY yet (BrasilAPI unavailable): about half the raw
// responses carry the issuer's city.
const toRawCity = (data: Obj) =>
  toCityName(
    asObject(data.emitente).municipio ??
      asObject(asObject(data.nfe).emitente).municipio,
  );

const toNumber = (value: unknown) => (typeof value === "number" ? value : null);

// What the panelist paid. `valor_a_pagar` (NFC-e) and `totais.valor_nfe` (NF-e) are net of
// receipt-level discounts. `valor_total` is gross in some layouts and net in others, so it is
// only the last resort, through the normalized total.
const toPaidTotal = (data: Obj, normalizedTotal: number | null) =>
  toNumber(data.normalizado_valor_a_pagar) ??
  toNumber(asObject(data.totais).normalizado_valor_nfe) ??
  normalizedTotal;

// A missing file, invalid JSON or a response without `data[0]` all mean the line-level
// invoice is not there.
const readRaw = async (accessKey: string) => {
  try {
    const response = JSON.parse(
      await readFile(join(paths.raw, `${accessKey}.json`), "utf8"),
    );
    const data = asObject(response.data?.[0]);

    return Object.keys(data).length ? data : null;
  } catch {
    return null;
  }
};

// Each table is written as NDJSON and loaded with explicit types, so a missing field is
// a NULL, never a guessed type.
const TABLES = {
  receipt: {
    access_key: "VARCHAR",
    panelist_id: "INTEGER",
    redeemed_at: "TIMESTAMP",
    issued_on: "DATE",
    key_month: "VARCHAR",
    issuer_cnpj: "VARCHAR",
    issuer_name: "VARCHAR",
    store_uf: "VARCHAR",
    store_city: "VARCHAR",
    city_source: "VARCHAR",
    city_registry: "VARCHAR",
    city_receipt: "VARCHAR",
    store_cnae: "VARCHAR",
    receipt_paid: "DOUBLE",
    source: "VARCHAR",
    ai_confidence: "DOUBLE",
  },
  receipt_line: {
    access_key: "VARCHAR",
    line_no: "INTEGER",
    product_code: "VARCHAR",
    description: "VARCHAR",
    quantity: "DOUBLE",
    unit: "VARCHAR",
    unit_price: "DOUBLE",
    line_total: "DOUBLE",
    ean: "VARCHAR",
    ncm: "VARCHAR",
  },
  product: {
    cnpj_root: "VARCHAR",
    product_code: "VARCHAR",
    description: "VARCHAR",
    brand: "VARCHAR",
    category_id: "VARCHAR",
    category: "VARCHAR",
    segment: "VARCHAR",
    confidence: "DOUBLE",
    needs_review: "BOOLEAN",
  },
  catalog_category: {
    id: "VARCHAR",
    label: "VARCHAR",
    segment: "VARCHAR",
  },
  category_mapping: {
    raw_segment: "VARCHAR",
    raw_category: "VARCHAR",
    category_id: "VARCHAR",
    label: "VARCHAR",
    segment: "VARCHAR",
    status: "VARCHAR",
  },
  panelist: {
    panelist_id: "INTEGER",
    source: "VARCHAR",
    sel: "VARCHAR",
    sel_group: "VARCHAR",
    birth_year: "INTEGER",
    age_band: "VARCHAR",
    gender: "VARCHAR",
    residence_uf: "VARCHAR",
    residence_city: "VARCHAR",
    residence_region: "VARCHAR",
  },
  uf: { uf: "VARCHAR", region: "VARCHAR" },
  snapshot: { build_id: "VARCHAR", built_at: "TIMESTAMP" },
} as const;

type TableName = keyof typeof TABLES;

export type SnapshotRows = Partial<Record<TableName, Obj[]>>;

const REGION_BY_UF = new Map(
  Object.entries(UFS_BY_REGION).flatMap(([region, ufs]) =>
    ufs.map((uf) => [uf, region as Region]),
  ),
);

// A valid GTIN has 8, 12, 13 or 14 digits; "SEM GTIN" and internal codes are dropped.
const toEan = (value: string | null) =>
  value && /^\d{8}$|^\d{12,14}$/.test(value) ? value : null;

const VIEWS = `
  -- One row per product, with the category the dashboard groups it by: the one the classifier
  -- picked from the closed list or, for a product classified before the list (or with
  -- nothing fitting), the approved map of its raw label. A proposed, pending or unmapped raw
  -- label keeps its own segment and name, with no id, so it stays visible and countable.
  CREATE VIEW v_product AS
  SELECT
    p.*,
    CASE
      WHEN c.id IS NOT NULL THEN c.id
      WHEN m.status = 'approved' THEN m.category_id
    END AS mapped_category_id,
    CASE
      WHEN c.id IS NOT NULL THEN c.label
      WHEN m.status = 'approved' THEN m.label
      ELSE p.category
    END AS mapped_category,
    CASE
      WHEN c.id IS NOT NULL THEN c.segment
      WHEN m.status = 'approved' THEN m.segment
      ELSE p.segment
    END AS mapped_segment,
    -- "approved": the category is settled, by the classifier or by the reviewed map.
    CASE
      WHEN c.id IS NOT NULL THEN 'approved'
      WHEN p.category IS NOT NULL THEN coalesce(m.status, 'unmapped')
    END AS mapping_status,
    -- The drill key of the contract: stable across builds while the map is unchanged.
    CASE
      WHEN c.id IS NOT NULL THEN 'cat:' || c.id
      WHEN m.status = 'approved' THEN 'cat:' || m.category_id
      WHEN p.category IS NOT NULL THEN 'raw:' || coalesce(p.segment, '') || '|' || p.category
    END AS group_key
  FROM product p
  LEFT JOIN catalog_category c ON c.id = p.category_id
  LEFT JOIN category_mapping m
    ON m.raw_segment = p.segment AND m.raw_category = p.category;

  CREATE VIEW v_line AS
  SELECT
    l.*,
    r.panelist_id, r.issued_on, r.key_month, r.issuer_cnpj, r.issuer_name,
    r.store_uf, r.store_city, r.city_source, r.store_cnae, r.receipt_paid,
    r.source, r.ai_confidence,
    p.brand, p.category, p.segment, p.confidence, p.needs_review,
    p.category_id AS classified_category_id,
    upper(strip_accents(coalesce(l.description, ''))) AS description_norm,
    upper(strip_accents(coalesce(p.brand, ''))) AS brand_norm,
    p.mapped_category_id, p.mapped_category, p.mapped_segment, p.mapping_status,
    coalesce(p.group_key, 'none') AS group_key
  FROM receipt_line l
  JOIN receipt r USING (access_key)
  LEFT JOIN v_product p
    ON p.cnpj_root = substr(l.access_key, 7, 8) AND p.product_code = l.product_code;

  -- R: the receipts a selection keeps, each with its owner's profile (NULL without one).
  -- An audience filter only keeps owners whose profile matches it.
  -- Every receipt that passes the filters, with its owner's profile.
  CREATE MACRO filtered_receipts(
    p_from, p_to, p_store_uf, p_exclude_ai,
    p_sel_group, p_age_band, p_region, p_residence_uf, p_gender
  ) AS TABLE
  SELECT
    r.*,
    pa.source AS profile_source, pa.sel_group, pa.age_band, pa.gender,
    pa.residence_uf, pa.residence_region
  FROM receipt r
  LEFT JOIN panelist pa USING (panelist_id)
  WHERE (p_from IS NULL OR r.issued_on >= CAST(p_from AS DATE))
    AND (p_to IS NULL OR r.issued_on <= CAST(p_to AS DATE))
    AND (p_store_uf IS NULL OR r.store_uf = p_store_uf)
    AND (NOT coalesce(p_exclude_ai, false) OR r.source <> 'ai')
    AND (p_sel_group IS NULL OR pa.sel_group = p_sel_group)
    AND (p_age_band IS NULL OR pa.age_band = p_age_band)
    AND (p_region IS NULL OR pa.residence_region = p_region)
    AND (p_residence_uf IS NULL OR pa.residence_uf = p_residence_uf)
    AND (p_gender IS NULL OR pa.gender = p_gender);

  -- R: the filtered receipts whose items are known. A receipt with no lines (an empty source
  -- answer, a photo that hides the items) cannot hold any category, so it stays out of every
  -- denominator; the base reports how many were left out.
  CREATE MACRO selected_receipts(
    p_from, p_to, p_store_uf, p_exclude_ai,
    p_sel_group, p_age_band, p_region, p_residence_uf, p_gender
  ) AS TABLE
  SELECT * FROM filtered_receipts(
    p_from, p_to, p_store_uf, p_exclude_ai,
    p_sel_group, p_age_band, p_region, p_residence_uf, p_gender
  ) f
  WHERE EXISTS (SELECT 1 FROM receipt_line l WHERE l.access_key = f.access_key);

  -- The focal product. \`seg:<segment>\` covers every line of that segment; \`none\` the
  -- unclassified lines.
  CREATE MACRO in_focus(line_group_key, line_segment, line_brand_norm, p_group_key, p_brand) AS
    (
      p_group_key IS NULL
      OR line_group_key = p_group_key
      OR (p_group_key LIKE 'seg:%' AND line_segment = substr(p_group_key, 5))
    )
    AND (p_brand IS NULL OR line_brand_norm = upper(strip_accents(p_brand)));
`;

// Rebuilds the analytics snapshot from DynamoDB (what was redeemed and classified) and
// data/raw (the line-level invoice). Writes a temp file and renames it, so a reader never
// sees a half-built database.
// Writes the tables, views and macros into a new DuckDB file. A missing table is created empty,
// so tests can build a small snapshot from a few fixture rows.
export const writeSnapshot = async (file: string, rows: SnapshotRows) => {
  await mkdir(dirname(file), { recursive: true });
  await rm(file, { force: true });

  const instance = await DuckDBInstance.create(file);
  const connection = await instance.connect();

  for (const [table, columns] of Object.entries(TABLES)) {
    const ndjson = `${file}.${table}.ndjson`;

    await writeFile(
      ndjson,
      (rows[table as TableName] ?? [])
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );

    const columnTypes = Object.entries(columns)
      .map(([name, type]) => `${name}: '${type}'`)
      .join(", ");

    await connection.run(
      `CREATE TABLE ${table} AS
       SELECT * FROM read_json('${ndjson}', format = 'newline_delimited', columns = {${columnTypes}})`,
    );

    await rm(ndjson);
  }

  await connection.run(VIEWS);

  connection.closeSync();
  instance.closeSync();
};

type BuildParams = {
  // "draft" builds with the category map under review, to compare it with the current one.
  map?: "current" | "draft";
  file?: string;
};

export const buildAnalytics = async ({
  map = "current",
  file = paths.analyticsDb,
}: BuildParams = {}) => {
  const {
    InvoicesRepository,
    ProductsRepository,
    CompaniesRepository,
    CategoriesRepository,
    PanelProfileProvider,
  } = inject.provide(
    "InvoicesRepository",
    "ProductsRepository",
    "CompaniesRepository",
    "CategoriesRepository",
    "PanelProfileProvider",
  );

  const [invoices, products, companies, mappings, profiles] = await Promise.all(
    [
      InvoicesRepository.listInvoices(),
      ProductsRepository.listProducts(),
      CompaniesRepository.listCompanies(),
      map === "draft"
        ? CategoriesRepository.listDrafts()
        : CategoriesRepository.listMappings(),
      PanelProfileProvider.listProfiles(),
    ],
  );

  const builtAt = new Date();

  const companyByCnpj = new Map(
    companies.map((company) => [company.cnpj, company]),
  );

  const rows: Record<TableName, Obj[]> = {
    receipt: [],
    receipt_line: [],
    product: [],
    catalog_category: CATEGORY_CATALOG.map(({ id, label, segment }) => ({
      id,
      label,
      segment,
    })),
    category_mapping: mappings.map((mapping) => ({
      raw_segment: mapping.rawSegment,
      raw_category: mapping.rawCategory,
      category_id: mapping.categoryId,
      label: mapping.label,
      segment: mapping.segment,
      status: mapping.status,
    })),
    panelist: profiles.map((profile) => ({
      panelist_id: profile.panelistId,
      source: profile.source,
      sel: profile.sel,
      sel_group: profile.sel && toSelGroup(profile.sel),
      birth_year: profile.birthYear,
      age_band:
        profile.birthYear &&
        toAgeBand(profile.birthYear, builtAt.getFullYear()),
      gender: profile.gender,
      residence_uf: profile.residenceUf,
      residence_city: profile.residenceCity,
      residence_region:
        profile.residenceUf && (REGION_BY_UF.get(profile.residenceUf) ?? null),
    })),
    uf: [...REGION_BY_UF].map(([uf, region]) => ({ uf, region })),
    snapshot: [{ build_id: randomUUID(), built_at: builtAt.toISOString() }],
  };
  const missingRaw: string[] = [];

  for (const { accessKey, panelistId, redeemedAt, aiReading } of invoices) {
    // An AI-read receipt has no raw answer: its transcription is the line-level invoice.
    const data = aiReading ? null : await readRaw(accessKey);

    if (!aiReading && !data) {
      missingRaw.push(accessKey);
      continue;
    }

    const invoice = aiReading?.invoice ?? normalizeInvoice(data!);
    const company = companyByCnpj.get(accessKey.slice(6, 20));
    const cityRegistry = toCityName(company?.city);
    const cityReceipt = data && toRawCity(data);

    rows.receipt.push({
      access_key: accessKey,
      panelist_id: panelistId,
      redeemed_at: redeemedAt,
      issued_on: invoice.issueDate || null,
      key_month: `20${accessKey.slice(2, 4)}-${accessKey.slice(4, 6)}`,
      issuer_cnpj: accessKey.slice(6, 20),
      issuer_name: invoice.issuerName || company?.name || null,
      store_uf: STATE_ABBREVIATION_MAP[accessKey.slice(0, 2)] ?? null,
      store_city: cityRegistry ?? cityReceipt,
      city_source:
        (cityRegistry && "registry") || (cityReceipt && "receipt") || null,
      city_registry: cityRegistry,
      city_receipt: cityReceipt,
      store_cnae: company?.cnaeDescription ?? null,
      receipt_paid: data ? toPaidTotal(data, invoice.total) : invoice.total,
      source: aiReading ? "ai" : "infosimples",
      ai_confidence: aiReading?.confidence ?? null,
    });

    for (const item of invoice.items)
      rows.receipt_line.push({
        access_key: accessKey,
        line_no: item.lineNumber,
        product_code: toProductCode(accessKey, item),
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        unit_price: item.unitPrice,
        line_total: item.totalPrice,
        ean: toEan(item.ean),
        ncm: item.ncm,
      });
  }

  for (const product of products)
    rows.product.push({
      cnpj_root: product.cnpjRoot,
      product_code: product.code,
      description: product.description,
      brand: product.brand,
      category_id: product.categoryId ?? null,
      category: product.category,
      segment: product.segment,
      confidence: product.confidence,
      needs_review: product.needsReview,
    });

  // A partial snapshot would publish wrong totals; the last complete one stays in place.
  if (missingRaw.length)
    throw new Error(
      `analyticsBuild aborted: ${missingRaw.length} receipt(s) without raw data: ${missingRaw.join(", ")}`,
    );

  const tempDb = `${file}.tmp`;

  await writeSnapshot(tempDb, rows);

  await rename(tempDb, file);

  return {
    file,
    receipts: rows.receipt.length,
    withCity: rows.receipt.filter(({ store_city }) => store_city).length,
    cityMismatch: rows.receipt.filter(
      ({ city_registry, city_receipt }) =>
        city_registry && city_receipt && city_registry !== city_receipt,
    ).length,
    lines: rows.receipt_line.length,
    products: rows.product.length,
    categoryMappings: rows.category_mapping.length,
    profiles: rows.panelist.length,
  };
};
