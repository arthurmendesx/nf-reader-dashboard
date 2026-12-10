import { z } from "zod";

import { PRODUCT_SEGMENTS } from "../../entities/Products/index.js";

import type { ProposeParams } from "./definition.js";

export const SYSTEM_PROMPT = `You consolidate the product categories of a Brazilian shopping panel.

An open-vocabulary classifier labelled every receipt item with a SEGMENT and a CATEGORY (Portuguese, lowercase, usually plural). The same idea sometimes arrives under different labels ("massas" and "macarrões") or under two segments ("cafés" in alimentação and in bebidas). A dashboard will group purchases by your result, so a client can read "category X is in N receipts".

For EVERY input pair, return exactly one mapping:
- categoryId: a stable slug (lowercase ASCII, words joined by "-", e.g. "papeis-higienicos"). Pairs that mean the same product category share the same categoryId.
- label: the display name in Portuguese, as a shopper or a brand manager would say it.
- segment: one of ${PRODUCT_SEGMENTS.join(", ")}. A categoryId always has one segment.
- isAmbiguous: true only when you cannot tell what the label means or which category it belongs to. Then keep its own categoryId and say why.
- reason: one short sentence when you merge, move a segment or mark it ambiguous; null otherwise.

Rules:
- Merge only true synonyms or the same category written differently. Keep categories a brand manager would track separately apart ("leites" vs "leites em pó" vs "leites condensados").
- Do not create broader parent groups: "cervejas" and "vinhos" stay two categories.
- Prefer the most common label (more receipts) as the label of a merged group.
- The same label under two segments is the same category unless the products truly differ (e.g. medicine for people vs for pets); pick the segment that fits the product.
- When an existing category fits, reuse its categoryId, label and segment exactly.`;

export const buildUserPrompt = ({ rawCategories, existing }: ProposeParams) => {
  const existingLines = existing.length
    ? existing
        .map(({ categoryId, label, segment }) => `- ${categoryId} | ${label} | ${segment}`)
        .join("\n")
    : "(none yet)";

  const rawLines = rawCategories
    .map(({ rawSegment, rawCategory, receipts }) => `- ${rawSegment} | ${rawCategory} | ${receipts}`)
    .join("\n");

  return `Existing categories (categoryId | label | segment):
${existingLines}

Pairs to map (segment | category | receipts):
${rawLines}`;
};

const mappingProperties = {
  rawSegment: { type: "string", enum: PRODUCT_SEGMENTS },
  rawCategory: { type: "string" },
  categoryId: { type: "string" },
  label: { type: "string" },
  segment: { type: "string", enum: PRODUCT_SEGMENTS },
  isAmbiguous: { type: "boolean" },
  reason: { type: ["string", "null"] },
};

export const jsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["mappings"],
  properties: {
    mappings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: Object.keys(mappingProperties),
        properties: mappingProperties,
      },
    },
  },
};

export const outputSchema = z.object({
  mappings: z.array(
    z.object({
      rawSegment: z.enum(PRODUCT_SEGMENTS),
      rawCategory: z.string().min(1),
      categoryId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
      label: z.string().trim().min(1),
      segment: z.enum(PRODUCT_SEGMENTS),
      isAmbiguous: z.boolean(),
      reason: z.string().nullable(),
    }),
  ),
});
