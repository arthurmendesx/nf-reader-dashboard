import type { CategoryId } from "../../../analytics/categoryCatalog.js";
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

  // One of the closed list, picked by the classifier. Absent on products classified before
  // the list existed, and null when nothing fit: both are grouped through the category map.
  categoryId?: CategoryId | null;
  // The classifier's own finer label, shown as the subcategory.
  category: string;
  // The category's segment when there is one; otherwise "outros".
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
