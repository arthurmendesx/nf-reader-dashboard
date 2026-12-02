import type { ProductSegment } from "../../entities/Products/index.js";

// A product already in the catalog, similar to the one being classified.
export type Neighbour = {
  description: string;
  brand: string | null;
  category: string;
  segment: ProductSegment;
  score: number;
};

export type ClassifyParams = {
  description: string;
  neighbours: Neighbour[];
  categories: string[];

  // closed: the category must be one of `categories`; open: a new one is allowed
  isClosed: boolean;
};

export type Classification = {
  brand: string | null;
  category: string;
  segment: ProductSegment;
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
