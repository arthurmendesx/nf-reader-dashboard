import { schema } from "../../_database/index.js";
import type { ProductSegment } from "../../Products/index.js";

// proposed: suggested by the LLM, not reviewed yet. approved: reviewed by a person.
// pending: ambiguous, so the dashboard keeps the raw label and counts it.
export const MAPPING_STATUSES = ["proposed", "approved", "pending"] as const;

export type MappingStatus = (typeof MAPPING_STATUSES)[number];

// The classifier's category vocabulary is open, so the same idea arrives under several raw
// labels, sometimes in two segments ("cafés" in alimentação and in bebidas). Each raw
// (segment, category) pair points to one stable category, and the dashboard groups by it.
export interface CategoryMapping {
  rawSegment: ProductSegment;
  rawCategory: string;

  categoryId: string;
  label: string;
  segment: ProductSegment;

  status: MappingStatus;
  reason: string | null;
}

export type CategoryMappingKey = Pick<
  CategoryMapping,
  "rawSegment" | "rawCategory"
>;

export const eCategoryMapping = schema.createEntity<CategoryMapping>().as({
  type: "CATEGORY_MAPPING",

  getPartitionKey: ["CATEGORY_MAPPING", ".rawSegment", ".rawCategory"],
  getRangeKey: ["#DATA"],
});

// The next map, built and compared before it replaces the current one. Same shape and
// partition; a different range key and type, so the build never reads it by accident.
export const eCategoryMappingDraft = schema.createEntity<CategoryMapping>().as({
  type: "CATEGORY_MAPPING_DRAFT",

  getPartitionKey: ["CATEGORY_MAPPING", ".rawSegment", ".rawCategory"],
  getRangeKey: ["#DRAFT"],
});
