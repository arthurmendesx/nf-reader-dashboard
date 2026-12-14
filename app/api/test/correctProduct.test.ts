import { describe, expect, it, vi } from "vitest";

import { isLabelOfAnotherCategory } from "../src/analytics/categoryCatalog.js";
import type { PurchasedItem } from "../src/entities/Panelists/index.js";
import type { Product } from "../src/entities/Products/index.js";
import { correctProduct } from "../src/rag/index.js";

const product: Product = {
  cnpjRoot: "11111111",
  code: "7",
  description: "ESPONJA BANHO ESF",
  brand: null,
  categoryId: "louca",
  category: "esponjas",
  segment: "limpeza",
  confidence: 0.6,
  needsReview: true,
};

// Two purchases of the product and one of another, from the same store.
const items = [
  { panelistId: 1, accessKey: "35261211111111000190650010000000011000000011", code: "7", issuedAt: "2026-12-01" },
  { panelistId: 2, accessKey: "35261211111111000190650010000000021000000021", code: "7", issuedAt: "2026-12-02" },
  { panelistId: 1, accessKey: "35261211111111000190650010000000011000000011", code: "8", issuedAt: "2026-12-01" },
] as PurchasedItem[];

const createDeps = () => {
  const saved: Product[] = [];

  return {
    saved,
    deps: {
      products: {
        getProduct: vi.fn(async () => product),
        saveProduct: vi.fn(async (next: Product) => {
          saved.push(next);
        }),
      },
      panelists: {
        listPurchasedItems: vi.fn(async () => items),
        setItemClassification: vi.fn(async () => {}),
      },
    },
  };
};

describe("correctProduct", () => {
  it("sets the category, its segment and the label, and leaves review", async () => {
    const { saved, deps } = createDeps();

    const result = await correctProduct(
      { cnpjRoot: "11111111", code: "7", categoryId: "cuidadosComAPele", subcategory: "esponjas de banho" },
      deps,
    );

    expect(saved).toEqual([
      expect.objectContaining({
        categoryId: "cuidadosComAPele",
        category: "esponjas de banho",
        segment: "higiene",
        needsReview: false,
      }),
    ]);
    expect(result.items).toBe(2);
    expect(deps.panelists.setItemClassification).toHaveBeenCalledWith(
      expect.objectContaining({ code: "7", category: "esponjas de banho", segment: "higiene" }),
    );
  });

  it("keeps the label when none is given, and none means outros", async () => {
    const { saved, deps } = createDeps();

    await correctProduct({ cnpjRoot: "11111111", code: "7", categoryId: "none" }, deps);

    expect(saved[0]).toMatchObject({ categoryId: null, category: "esponjas", segment: "outros" });
  });
});

describe("isLabelOfAnotherCategory", () => {
  it("flags a label only other categories cover, never an unknown or ambiguous one", () => {
    expect(isLabelOfAnotherCategory("cabelos", "detergentes")).toBe(true);
    expect(isLabelOfAnotherCategory("louca", "esponjas")).toBe(false);
    expect(isLabelOfAnotherCategory("cabelos", "um rótulo novo")).toBe(false);
  });
});
