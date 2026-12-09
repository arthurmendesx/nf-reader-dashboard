import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";

import { paths } from "../config.js";
import { toProductCode } from "../entities/Products/index.js";
import { inject } from "../injectors/index.js";
import { normalizeInvoice } from "../steps/normalize.js";
import { STATE_ABBREVIATION_MAP } from "../steps/routing.js";

type Obj = Record<string, unknown>;

const asObject = (value: unknown): Obj =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Obj) : {};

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
    asObject(data.emitente).municipio ?? asObject(asObject(data.nfe).emitente).municipio,
  );

const readRaw = async (accessKey: string) => {
  try {
    const response = JSON.parse(
      await readFile(join(paths.raw, `${accessKey}.json`), "utf8"),
    );

    return asObject(response.data?.[0]);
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
    store_cnae: "VARCHAR",
    receipt_total: "DOUBLE",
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
    brand: "VARCHAR",
    category: "VARCHAR",
    segment: "VARCHAR",
    confidence: "DOUBLE",
    needs_review: "BOOLEAN",
  },
} as const;

type TableName = keyof typeof TABLES;

// A valid GTIN has 8, 12, 13 or 14 digits; "SEM GTIN" and internal codes are dropped.
const toEan = (value: string | null) =>
  value && /^\d{8}$|^\d{12,14}$/.test(value) ? value : null;

const VIEWS = `
  CREATE VIEW v_line AS
  SELECT
    l.*,
    r.panelist_id, r.issued_on, r.key_month, r.issuer_cnpj, r.issuer_name,
    r.store_uf, r.store_city, r.store_cnae,
    p.brand, p.category, p.segment, p.confidence, p.needs_review,
    upper(strip_accents(coalesce(l.description, ''))) AS description_norm,
    upper(strip_accents(coalesce(p.brand, ''))) AS brand_norm
  FROM receipt_line l
  JOIN receipt r USING (access_key)
  LEFT JOIN product p
    ON p.cnpj_root = substr(l.access_key, 7, 8) AND p.product_code = l.product_code;
`;

// Rebuilds the analytics snapshot from DynamoDB (what was redeemed and classified) and
// data/raw (the line-level invoice). Writes a temp file and renames it, so a reader never
// sees a half-built database.
export const buildAnalytics = async () => {
  const { InvoicesRepository, ProductsRepository, CompaniesRepository } = inject.provide(
    "InvoicesRepository",
    "ProductsRepository",
    "CompaniesRepository",
  );

  const [invoices, products, companies] = await Promise.all([
    InvoicesRepository.listInvoices(),
    ProductsRepository.listProducts(),
    CompaniesRepository.listCompanies(),
  ]);

  const companyByCnpj = new Map(companies.map((company) => [company.cnpj, company]));

  const rows: Record<TableName, Obj[]> = { receipt: [], receipt_line: [], product: [] };
  const missingRaw: string[] = [];

  for (const { accessKey, panelistId, redeemedAt } of invoices) {
    const data = await readRaw(accessKey);

    if (!data) {
      missingRaw.push(accessKey);
      continue;
    }

    const invoice = normalizeInvoice(data);
    const company = companyByCnpj.get(accessKey.slice(6, 20));

    rows.receipt.push({
      access_key: accessKey,
      panelist_id: panelistId,
      redeemed_at: redeemedAt,
      issued_on: invoice.issueDate || null,
      key_month: `20${accessKey.slice(2, 4)}-${accessKey.slice(4, 6)}`,
      issuer_cnpj: accessKey.slice(6, 20),
      issuer_name: invoice.issuerName || null,
      store_uf: STATE_ABBREVIATION_MAP[accessKey.slice(0, 2)] ?? null,
      store_city: toCityName(company?.city) ?? toRawCity(data),
      store_cnae: company?.cnaeDescription ?? null,
      receipt_total: invoice.total,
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
      brand: product.brand,
      category: product.category,
      segment: product.segment,
      confidence: product.confidence,
      needs_review: product.needsReview,
    });

  await mkdir(paths.analytics, { recursive: true });

  const tempDb = `${paths.analyticsDb}.tmp`;

  await rm(tempDb, { force: true });

  const instance = await DuckDBInstance.create(tempDb);
  const connection = await instance.connect();

  for (const [table, columns] of Object.entries(TABLES)) {
    const file = join(paths.analytics, `${table}.ndjson`);

    await writeFile(
      file,
      rows[table as TableName].map((row) => JSON.stringify(row)).join("\n"),
    );

    const columnTypes = Object.entries(columns)
      .map(([name, type]) => `${name}: '${type}'`)
      .join(", ");

    await connection.run(
      `CREATE TABLE ${table} AS
       SELECT * FROM read_json('${file}', format = 'newline_delimited', columns = {${columnTypes}})`,
    );

    await rm(file);
  }

  await connection.run(VIEWS);

  connection.closeSync();
  instance.closeSync();

  await rename(tempDb, paths.analyticsDb);

  return {
    file: paths.analyticsDb,
    receipts: rows.receipt.length,
    withCity: rows.receipt.filter(({ store_city }) => store_city).length,
    lines: rows.receipt_line.length,
    products: rows.product.length,
    missingRaw,
  };
};
