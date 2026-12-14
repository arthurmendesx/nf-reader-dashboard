import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PurchasedItem } from "../src/entities/Panelists/index.js";
import {
  type Product,
  type ProductKey,
  toProductId,
} from "../src/entities/Products/index.js";
import { VectorStoreProvider } from "../src/providers/vectorStore/index.js";
import { type RagDeps, classifyItems, resetCatalog } from "../src/rag/index.js";

// Two stores: the CNPJ root sits at positions 7-14 of the 44-digit key.
const accessKey = (root: string) =>
  `352603${root}000190650010000123451000123456`;

const item = (root: string, code: string, description: string): PurchasedItem => ({
  panelistId: 1001,
  accessKey: accessKey(root),
  code,
  description,
  quantity: 1,
  total: 1,
  issuedAt: "2025-11-28",
  category: null,
  segment: null,
});

// Descriptions map to fixed vectors: the two Coca-Colas are close, the detergent is far.
const VECTORS: Record<string, number[]> = {
  "COCA COLA 1LT": [1, 0, 0],
  "REF COCA COLA 350ML": [0.95, 0.05, 0],
  "DETERGENTE UNO 500ML": [0, 0, 1],
};

let deps: RagDeps & {
  embedding: { embed: ReturnType<typeof vi.fn> };
  classifier: { classify: ReturnType<typeof vi.fn> };
};

let catalog: Map<string, Product>;

beforeEach(() => {
  catalog = new Map();

  deps = {
    panelists: {
      listPurchasedItems: async () => [
        item("22222222", "9", "DETERGENTE UNO 500ML"),
        item("11111111", "1", "COCA COLA 1LT"),
        item("11111111", "2", "REF COCA COLA 350ML"),
        item("11111111", "1", "COCA COLA 1LT"), // bought again: same product
      ],
    },

    products: {
      getProducts: async (keys: ProductKey[]) =>
        keys.flatMap((key) => catalog.get(toProductId(key)) ?? []),
      saveProduct: async (product: Product) => {
        catalog.set(toProductId(product), product);
      },
      listProducts: async () => [...catalog.values()],
      deleteProduct: async (key: ProductKey) => {
        catalog.delete(toProductId(key));
      },
    } as never,

    embedding: {
      embed: vi.fn(async (texts: string[]) => ({
        vectors: texts.map((text) => VECTORS[text]),
        inputTokens: texts.length,
      })),
    },

    vectorStore: new VectorStoreProvider({
      file: join(mkdtempSync(join(tmpdir(), "rag-")), "vectors.jsonl"),
    }),

    classifier: {
      classify: vi.fn(async ({ description }: { description: string }) => ({
        classification: {
          brand: description.includes("COCA") ? "coca-cola" : "uno",
          categoryId: description.includes("COCA") ? ("refrigerantes" as const) : null,
          subcategory: description.includes("COCA") ? "refrigerantes" : "detergentes",
          confidence: description.includes("REF") ? 0.5 : 0.9,
        },
        inputTokens: 10,
        outputTokens: 5,
      })),
    },
  };
});

describe("classifyItems", () => {
  it("classifies each product once, in key order", async () => {
    const summary = await classifyItems({}, deps);

    expect(summary.products).toBe(3);
    expect(summary.classified).toBe(3);
    expect(deps.classifier.classify).toHaveBeenCalledTimes(3);
    expect(
      deps.classifier.classify.mock.calls.map(([params]) => params.description),
    ).toEqual(["COCA COLA 1LT", "REF COCA COLA 350ML", "DETERGENTE UNO 500ML"]);
  });

  it("gives an earlier similar product as a neighbour, but not an unrelated one", async () => {
    await classifyItems({}, deps);

    const [, second, third] = deps.classifier.classify.mock.calls.map(
      ([params]) => params,
    );

    expect(second.neighbours.map(({ description }: Product) => description)).toEqual([
      "COCA COLA 1LT",
    ]);
    expect(third.neighbours).toEqual([]); // the Coca-Colas score 0 against the detergent
  });

  it("saves the picked category with its segment; with none, the label waits in outros", async () => {
    await classifyItems({}, deps);

    expect(catalog.get("11111111#1")).toMatchObject({
      categoryId: "refrigerantes",
      category: "refrigerantes",
      segment: "bebidas",
    });
    expect(catalog.get("22222222#9")).toMatchObject({
      categoryId: null,
      category: "detergentes",
      segment: "outros",
    });
  });

  it("flags for review a label the list places in another category", async () => {
    deps.classifier.classify.mockImplementation(async () => ({
      classification: { brand: null, categoryId: "cabelos", subcategory: "detergentes", confidence: 0.95 },
      inputTokens: 10,
      outputTokens: 5,
    }));

    const summary = await classifyItems({}, deps);

    expect(summary.labelMismatch).toBe(3);
    expect(catalog.get("22222222#9")?.needsReview).toBe(true);
  });

  it("flags low confidence for review", async () => {
    const summary = await classifyItems({}, deps);

    expect(summary.needsReview).toBe(1);
    expect(catalog.get("11111111#2")?.needsReview).toBe(true);
  });

  it("skips the catalog listing and AI calls when every product is known", async () => {
    await classifyItems({}, deps);

    const listProducts = vi.spyOn(deps.products, "listProducts");
    deps.embedding.embed.mockClear();
    deps.classifier.classify.mockClear();

    const summary = await classifyItems({}, deps);

    expect(summary.alreadyClassified).toBe(3);
    expect(listProducts).not.toHaveBeenCalled();
    expect(deps.embedding.embed).not.toHaveBeenCalled();
    expect(deps.classifier.classify).not.toHaveBeenCalled();
  });

  it("passes the closed subcategory list", async () => {
    await classifyItems({ closedCategories: ["refrigerantes", "detergentes"] }, deps);

    for (const [params] of deps.classifier.classify.mock.calls) {
      expect(params.isClosed).toBe(true);
      expect(params.subcategories).toEqual(["refrigerantes", "detergentes"]);
    }
  });

  it("classifies one invoice batch at a time", async () => {
    const first = await classifyItems({ invoiceLimit: 1 }, deps);

    expect(first.invoices).toBe(1);
    expect(first.classified).toBe(2); // the two Coca-Colas of store 11111111

    const second = await classifyItems({ invoiceLimit: 1 }, deps);

    expect(second.classified).toBe(1); // the next invoice: the detergent
    expect(second.alreadyClassified).toBe(2);
  });

  it("counts a failure and goes on", async () => {
    deps.classifier.classify.mockRejectedValueOnce(new Error("boom"));

    const summary = await classifyItems({}, deps);

    expect(summary.failed).toBe(1);
    expect(summary.classified).toBe(2);
  });

  it("resetCatalog empties products and vectors", async () => {
    await classifyItems({}, deps);

    expect(await resetCatalog(deps)).toEqual({ deletedProducts: 3 });
    expect(catalog.size).toBe(0);
    expect(await deps.vectorStore.findNearest([1, 0, 0], 5)).toEqual([]);
  });
});
