import type { CategoryMapping } from "../../entities/Categories/index.js";
import type { ProductSegment } from "../../entities/Products/index.js";

// A raw (segment, category) pair the classifier produced, with how many receipts carry it.
export type RawCategory = {
  rawSegment: ProductSegment;
  rawCategory: string;
  receipts: number;
};

// No category of the list fits: the pair stays pending for a person to decide.
export const NO_CATEGORY = "none";

// One category of the approved closed list, with the raw labels it already covers as examples.
export type CatalogCategory = {
  id: string;
  label: string;
  segment: ProductSegment;
  raw: readonly string[];
};

export type ProposeParams = {
  rawCategories: RawCategory[];
  catalog: readonly CatalogCategory[];
};

// `isAmbiguous`: no category of the list fits; the pair stays pending for a person.
export type ProposedMapping = Omit<CategoryMapping, "status"> & {
  isAmbiguous: boolean;
};

export type ProposeResult = {
  mappings: ProposedMapping[];
  inputTokens: number;
  outputTokens: number;
};

export interface IAICategoryMapperProvider {
  propose(params: ProposeParams): Promise<ProposeResult>;
}
