import type { CatalogCategory, CategoryId } from "../../analytics/categoryCatalog.js";

// A product already classified, similar to the one being classified. Products classified
// before the closed list have no `categoryId`.
export type Neighbour = {
  description: string;
  brand: string | null;
  categoryId: CategoryId | null;
  subcategory: string;
  score: number;
};

export type ClassifyParams = {
  description: string;
  neighbours: Neighbour[];
  catalog: readonly CatalogCategory[];
  subcategories: string[];

  // closed: the subcategory must be one of `subcategories`; open: a new one is allowed.
  // The category is always one of `catalog`.
  isClosed: boolean;
};

// `categoryId` null: no category of the list fits, so the product waits for the category map.
export type Classification = {
  brand: string | null;
  categoryId: CategoryId | null;
  subcategory: string;
  confidence: number;
};

export type ClassifyResult = {
  classification: Classification;
  inputTokens: number;
  outputTokens: number;
};

export interface IAIProductClassifierProvider {
  classify(params: ClassifyParams): Promise<ClassifyResult>;
}
