import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { paths } from "../src/config.js";
import {
  QUERY_CONTRACT,
  type QueryId,
  type QueryParams,
} from "../src/analytics/contract.js";
import { runQuery } from "../src/analytics/queries/index.js";

// Runs every contract query on the current snapshot and validates the answer against its
// response schema, so a SQL change that drifts from the contract breaks here, not in the front.
const ask = async <Id extends QueryId>(
  queryId: Id,
  params: QueryParams<Id>,
) => {
  const { params: paramsSchema, response } = QUERY_CONTRACT[queryId];

  return response.parse(
    await runQuery(queryId, paramsSchema.parse(params)),
  ) as ReturnType<(typeof QUERY_CONTRACT)[Id]["response"]["parse"]>;
};

describe.skipIf(!existsSync(paths.analyticsDb))("analytics contract", () => {
  it("answers every query in the contract shape, with the same snapshot and base", async () => {
    const categories = await ask("categories", {});
    const top = categories.rows.find(({ level }) => level === "category")!;
    const brands = await ask("categoryBrands", { groupKey: top.groupKey });
    const brand = brands.rows.find((row) => row.brand)?.brand ?? undefined;

    const answers = [
      categories,
      brands,
      await ask("filterOptions", {}),
      await ask("byUf", { groupKey: top.groupKey, brand, geography: "store" }),
      await ask("evidence", { groupKey: top.groupKey, limit: 5 }),
      await ask("brief", { groupKey: top.groupKey }),
    ];

    expect(new Set(answers.map(({ snapshot }) => snapshot.buildId)).size).toBe(
      1,
    );
    expect(new Set(answers.map(({ base }) => base.receipts)).size).toBe(1);
  });

  it("counts the same receipts for one focus in every query", async () => {
    const { rows } = await ask("categories", {});
    const { groupKey, receipts, buyers } = rows.find(
      ({ level }) => level === "category",
    )!;

    const brief = await ask("brief", { groupKey });
    const evidence = await ask("evidence", { groupKey, limit: 200 });
    const byUf = await ask("byUf", { groupKey, geography: "store" });
    const brands = await ask("categoryBrands", { groupKey });

    expect(brief.matching).toEqual({ receipts, buyers });
    expect(evidence.matching).toEqual({ receipts, buyers });
    expect(byUf.rows.reduce((sum, row) => sum + row.focus.receipts, 0)).toBe(
      receipts,
    );
    expect(brands.category.receipts).toBe(receipts);
  });

  it("keeps the other geography's filter on the map", async () => {
    const { rows } = await ask("categories", {});
    const { groupKey } = rows.find(({ level }) => level === "category")!;
    const fromSp = await ask("byUf", {
      groupKey,
      geography: "residence",
      storeUf: "SP",
    });
    const spStores = await ask("brief", { groupKey, storeUf: "SP" });
    const sum = (key: "eligible" | "focus") =>
      fromSp.rows.reduce((total, row) => total + row[key].receipts, 0);

    expect(sum("focus")).toBeLessThanOrEqual(spStores.matching.receipts);
    expect(sum("eligible")).toBeLessThanOrEqual(spStores.base.receipts);
  });

  it("returns all 27 UFs and the basket of a matched receipt", async () => {
    const { rows } = await ask("categories", {});
    const { groupKey } = rows.find(({ level }) => level === "category")!;
    const byUf = await ask("byUf", { groupKey, geography: "store" });
    const [first] = (await ask("evidence", { groupKey, limit: 1 })).rows;
    const basket = await ask("receiptBasket", {
      accessKey: first.accessKey,
      groupKey,
    });

    expect(byUf.rows).toHaveLength(27);
    expect(basket.receipt?.accessKey).toBe(first.accessKey);
    expect(
      basket.rows.filter(({ isMatch }) => isMatch).map(({ lineNo }) => lineNo),
    ).toEqual(first.matchedLines);
  });

  it("keeps the base when a filter leaves no rows, and an empty audience is an honest 0", async () => {
    const nothing = await ask("categories", {
      from: "1990-01-01",
      to: "1990-01-31",
    });
    const audience = await ask("categories", { selGroup: "A" });

    expect(nothing.rows).toEqual([]);
    expect(nothing.base.receipts).toBe(0);
    expect(audience.base.profiles.withProfile).toBe(audience.base.buyers);
  });
});
