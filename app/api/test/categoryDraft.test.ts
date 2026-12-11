import { describe, expect, it } from "vitest";

import { CATEGORY_CATALOG } from "../src/analytics/categoryCatalog.js";
import { toDraftMappings } from "../src/analytics/categoryDraft.js";

const rawCategories = [
  { rawSegment: "higiene", rawCategory: "xampus" },
  { rawSegment: "higiene", rawCategory: "pentes" },
  { rawSegment: "casa", rawCategory: "artigos diversos" },
] as const;

describe("toDraftMappings", () => {
  it("maps a catalog pair to its category, approved", () => {
    const [xampus] = toDraftMappings([...rawCategories]);

    expect(xampus).toMatchObject({
      categoryId: "cabelos",
      label: "Cabelos",
      segment: "higiene",
      status: "approved",
    });
  });

  it("sends a pair removed from the catalog back to review, never to its old category", () => {
    const withoutPentes = CATEGORY_CATALOG.map((category) => ({
      ...category,
      raw: category.raw.filter((raw) => raw !== "higiene|pentes"),
    }));

    const [, pentes] = toDraftMappings([...rawCategories], withoutPentes);

    expect(pentes).toMatchObject({ categoryId: "none", status: "pending" });
    expect(pentes.reason).toMatch(/not in the catalog/);
  });

  it("drafts every raw pair exactly once", () => {
    const mappings = toDraftMappings([...rawCategories]);

    expect(mappings.map(({ rawCategory }) => rawCategory)).toEqual(
      rawCategories.map(({ rawCategory }) => rawCategory),
    );
    expect(mappings[2]).toMatchObject({ status: "pending" });
  });
});
