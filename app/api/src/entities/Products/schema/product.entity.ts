import { schema } from "../../_database/index.js";

// Closed on purpose: categories are open and fine-grained, segments group them and are an
// index key, so a free-text segment would split one family across partitions.
export const PRODUCT_SEGMENTS = [
  "alimentação",
  "bebidas",
  "higiene",
  "limpeza",
  "casa",
  "saúde",
  "pet",
  "outros",
] as const;

export type ProductSegment = (typeof PRODUCT_SEGMENTS)[number];

// Global catalog: item codes are set by each store, so the CNPJ root scopes the code.
export interface Product {
  cnpjRoot: string;
  code: string;

  description: string;

  brand: string | null; // produce, bakery and bulk items have none
  category: string;
  segment: ProductSegment;
  confidence: number;
  needsReview: boolean;
}

export type ProductKey = Pick<Product, "cnpjRoot" | "code">;

export const eProduct = schema.createEntity<Product>().as({
  type: "PRODUCT",

  getPartitionKey: ["PRODUCT", ".cnpjRoot", ".code"],
  getRangeKey: ["#DATA"],

  indexes: {
    byNeedsReview: {
      getPartitionKey: ({ needsReview }: Pick<Product, "needsReview">) =>
        needsReview ? ["NEEDS_REVIEW"] : null,

      getRangeKey: ({
        needsReview,
        confidence,
      }: Pick<Product, "needsReview" | "confidence">) =>
        needsReview ? [confidence.toFixed(2)] : null,
      index: "Index1",
    },
  },
});
