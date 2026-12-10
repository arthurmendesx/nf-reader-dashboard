import type { CategoryMapping } from "../../entities/Categories/index.js";
import type { ProductSegment } from "../../entities/Products/index.js";

// A raw (segment, category) pair the classifier produced, with how many receipts carry it.
export type RawCategory = {
  rawSegment: ProductSegment;
  rawCategory: string;
  receipts: number;
};

export type ProposeParams = {
  rawCategories: RawCategory[];

  // Categories already in the map: a new raw label should reuse one of their ids.
  existing: Pick<CategoryMapping, "categoryId" | "label" | "segment">[];
};

export type ProposedMapping = Omit<CategoryMapping, "status"> & { isAmbiguous: boolean };

export type ProposeResult = {
  mappings: ProposedMapping[];
  inputTokens: number;
  outputTokens: number;
};

export interface IAICategoryMapperProvider {
  propose(params: ProposeParams): Promise<ProposeResult>;
}
