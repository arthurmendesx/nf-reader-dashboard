import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { writeSnapshot } from "../src/analytics/build.js";
import {
  QUERY_CONTRACT,
  type QueryId,
  type QueryParams,
} from "../src/analytics/contract.js";
import { runQuery } from "../src/analytics/queries/index.js";

// Two receipts that cross UFs on purpose: a BA resident buying in SP, an SP resident in BA.
const SP_STORE_KEY = `35261112345678000190650010000000011000000011`;
const BA_STORE_KEY = `29261187654321000190650010000000021000000021`;
const BA_RESIDENT = 900_000_001;
const SP_RESIDENT = 900_000_002;

const receipt = (accessKey: string, panelistId: number, storeUf: string) => ({
  access_key: accessKey,
  panelist_id: panelistId,
  issued_on: "2026-11-10",
  issuer_cnpj: accessKey.slice(6, 20),
  store_uf: storeUf,
  source: "infosimples",
});

const line = (accessKey: string) => ({
  access_key: accessKey,
  line_no: 1,
  product_code: "P1",
  description: "REFRIGERANTE COLA 2L",
  line_total: 10,
});

const product = (accessKey: string) => ({
  cnpj_root: accessKey.slice(6, 14),
  product_code: "P1",
  brand: "Cola",
  category: "refrigerantes",
  segment: "bebidas",
});

const profile = (
  panelistId: number,
  residenceUf: string,
  residenceRegion: string,
) => ({
  panelist_id: panelistId,
  source: "mock",
  residence_uf: residenceUf,
  residence_region: residenceRegion,
});

let dir: string;
let file: string;

const ask = async <Id extends QueryId>(
  queryId: Id,
  params: QueryParams<Id>,
  from = file,
) => {
  const { params: paramsSchema, response } = QUERY_CONTRACT[queryId];

  return response.parse(
    await runQuery(queryId, paramsSchema.parse(params), from),
  ) as ReturnType<(typeof QUERY_CONTRACT)[Id]["response"]["parse"]>;
};

const receiptsByUf = (rows: { uf: string; focus: { receipts: number } }[]) =>
  Object.fromEntries(
    rows
      .filter(({ focus }) => focus.receipts)
      .map(({ uf, focus }) => [uf, focus.receipts]),
  );

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "analytics-"));
  file = join(dir, "fixture.duckdb");

  await writeSnapshot(file, {
    receipt: [
      receipt(SP_STORE_KEY, BA_RESIDENT, "SP"),
      receipt(BA_STORE_KEY, SP_RESIDENT, "BA"),
      receipt("31261112345678000190650010000000031000000031", 900_000_003, "MG"),
    ],
    receipt_line: [line(SP_STORE_KEY), line(BA_STORE_KEY)],
    // SP: an older product, grouped through the map. BA: the classifier picked the category
    // itself, and its own label has no map entry.
    product: [
      product(SP_STORE_KEY),
      { ...product(BA_STORE_KEY), category_id: "refrigerantes", category: "colas" },
    ],
    catalog_category: [{ id: "refrigerantes", label: "Refrigerantes", segment: "bebidas" }],
    category_mapping: [
      {
        raw_segment: "bebidas",
        raw_category: "refrigerantes",
        category_id: "refrigerantes",
        label: "Refrigerantes",
        segment: "bebidas",
        status: "approved",
      },
    ],
    panelist: [
      profile(BA_RESIDENT, "BA", "Nordeste"),
      profile(SP_RESIDENT, "SP", "Sudeste"),
    ],
    uf: [
      { uf: "BA", region: "Nordeste" },
      { uf: "SP", region: "Sudeste" },
    ],
    snapshot: [{ build_id: "fixture", built_at: "2026-12-11T00:00:00Z" }],
  });
});

afterAll(() => rm(dir, { recursive: true, force: true }));

describe("byUf across geographies", () => {
  const groupKey = "cat:refrigerantes";

  it("maps where BA residents shop: the SP store only", async () => {
    const answer = await ask("byUf", {
      groupKey,
      geography: "store",
      residenceUf: "BA",
    });

    expect(receiptsByUf(answer.rows)).toEqual({ SP: 1 });
    expect(answer.base.receipts).toBe(1);
  });

  it("maps where SP-store buyers live: BA only", async () => {
    const answer = await ask("byUf", {
      groupKey,
      geography: "residence",
      storeUf: "SP",
    });

    expect(receiptsByUf(answer.rows)).toEqual({ BA: 1 });
    expect(answer.base.receipts).toBe(1);
  });

  it("drops the mapped geography's own filter from the rows and the base alike", async () => {
    const answer = await ask("byUf", {
      groupKey,
      geography: "store",
      storeUf: "SP",
    });

    expect(receiptsByUf(answer.rows)).toEqual({ BA: 1, SP: 1 });
    expect(answer.base.receipts).toBe(2);
    expect(answer.base.noItemsExcluded).toBe(1);
  });

  it("opens the receipts behind a clicked UF with the opposite UF as filter", async () => {
    const answer = await ask("evidence", {
      groupKey,
      residenceUf: "BA",
      geography: "store",
      uf: "SP",
    });

    expect(answer.rows.map(({ accessKey }) => accessKey)).toEqual([
      SP_STORE_KEY,
    ]);
  });
});


it("searches the mapped category and reports receipts without items separately", async () => {
  const result = await ask("searchLines", { groupKey: "cat:refrigerantes", q: "cola" });

  expect(result.base.receipts).toBe(2);
  expect(result.base.noItemsExcluded).toBe(1);
  expect(result.rows).toHaveLength(2);
  for (const row of result.rows) {
    expect(row.category).toBe("Refrigerantes");
    expect(row.bucket).toBe("identified");
  }
});


it("matches every eligible receipt in an unfiltered Explorer search", async () => {
  const { base, rows, matchedReceipts } = await ask("searchLines", {});
  expect(base.receipts).toBe(2);
  expect(base.noItemsExcluded).toBe(1);
  expect(new Set(rows.map(row => row.accessKey)).size).toBe(base.receipts);
  expect(matchedReceipts).toBe(base.receipts);
});

it("groups a product by the category the classifier picked, with no map entry", async () => {
  const picked = await ask("searchLines", { groupKey: "cat:refrigerantes" });
  const unmapped = await ask("searchLines", { groupKey: "raw:bebidas|colas" });

  expect(picked.matchedReceipts).toBe(2);
  expect(unmapped.rows).toEqual([]);
});

it("lists each product once, searchable by its subcategory, with its category", async () => {
  const all = await ask("catalogProducts", {});
  const colas = await ask("catalogProducts", { q: "Colas" });

  expect(all.picked).toEqual({ products: 2, needsReview: 0 });
  expect(all.byCategory).toEqual([
    { groupKey: "cat:refrigerantes", label: "Refrigerantes", segment: "bebidas", products: 2 },
  ]);
  expect(colas.rows).toEqual([
    expect.objectContaining({ category: "Refrigerantes", subcategory: "colas", receipts: 1 }),
  ]);
});

it("pages the lines while the cards and charts keep counting every match", async () => {
  const first = await ask("searchLines", { limit: 1 });
  const second = await ask("searchLines", { limit: 1, offset: 1 });

  expect(first.rows).toHaveLength(1);
  expect(second.rows).toHaveLength(1);
  expect(first.rows[0].accessKey).not.toBe(second.rows[0].accessKey);

  for (const page of [first, second]) {
    expect(page.picked).toMatchObject({ lines: 2, receipts: 2 });
    expect(page.buckets).toEqual([expect.objectContaining({ bucket: "all", lines: 2, receipts: 2 })]);
    expect(page.picked.storeUf.map(({ name }) => name).sort()).toEqual(["BA", "SP"]);
  }
});

describe("brief: the audience behind a purchase rule", () => {
  it("returns who bought, with the purchases that matched", async () => {
    const audience = await ask("brief", { groupKey: "cat:refrigerantes", brand: "cola" });

    expect(audience.matching).toEqual({ receipts: 2, buyers: 2 });
    expect(audience.panelistIds).toEqual([BA_RESIDENT, SP_RESIDENT]);
    expect(audience.rows[0]).toMatchObject({
      panelistId: BA_RESIDENT,
      profile: { residenceUf: "BA", mock: true },
      receipts: 1,
      lines: 1,
      spend: 10,
      lastPurchaseOn: "2026-11-10",
      products: ["REFRIGERANTE COLA 2L"],
    });
  });

  it("narrows by subcategory, profile and period together", async () => {
    const colas = { groupKey: "cat:refrigerantes", subcategory: "colas" };

    expect((await ask("brief", colas)).panelistIds).toEqual([SP_RESIDENT]);
    expect((await ask("brief", { ...colas, region: "Sudeste" })).panelistIds).toEqual([
      SP_RESIDENT,
    ]);
    expect((await ask("brief", { ...colas, region: "Nordeste" })).panelistIds).toEqual([]);
    expect((await ask("brief", { ...colas, from: "2026-11-11" })).panelistIds).toEqual([]);
  });

  it("needs one line to meet the whole rule, not two lines of the same receipt", async () => {
    const mixed = join(dir, "mixed.duckdb");
    const products = [
      { code: "P1", brand: "dove", category: "sabonetes" },
      { code: "P2", brand: "seda", category: "xampus" },
    ];

    await writeSnapshot(mixed, {
      receipt: [receipt(SP_STORE_KEY, BA_RESIDENT, "SP")],
      receipt_line: products.map(({ code }, index) => ({
        ...line(SP_STORE_KEY),
        line_no: index + 1,
        product_code: code,
      })),
      product: products.map(({ code, ...labels }) => ({
        ...product(SP_STORE_KEY),
        ...labels,
        product_code: code,
      })),
      snapshot: [{ build_id: "mixed", built_at: "2026-12-11T00:00:00Z" }],
    });

    expect((await ask("brief", { brand: "dove" }, mixed)).panelistIds).toEqual([BA_RESIDENT]);
    expect(
      (await ask("brief", { brand: "dove", subcategory: "xampus" }, mixed)).panelistIds,
    ).toEqual([]);
  });

  it("pages the rows while the ids keep everyone", async () => {
    const page = await ask("brief", { limit: 1, offset: 1 });

    expect(page.rows.map(({ panelistId }) => panelistId)).toEqual([SP_RESIDENT]);
    expect(page.panelistIds).toHaveLength(2);
  });

  it("offers each category and its subcategories as filter options", async () => {
    const { rows } = await ask("filterOptions", {});

    expect(rows.filter(({ kind }) => kind === "category")).toEqual([
      expect.objectContaining({ value: "cat:refrigerantes", label: "Refrigerantes", receipts: 2 }),
    ]);
    expect(rows.find(({ value }) => value === "colas")).toMatchObject({
      kind: "subcategory",
      categoryKeys: ["cat:refrigerantes"],
    });
  });
});
