import { z } from "zod";

import { PRODUCT_SEGMENTS } from "../../entities/Products/index.js";

import {
  type CatalogCategory,
  NO_CATEGORY,
  type ProposeParams,
} from "./definition.js";

export const SYSTEM_PROMPT = `You map product labels of a Brazilian shopping panel onto a closed list of categories.

An open-vocabulary classifier labelled every receipt item with a SEGMENT and a CATEGORY (Portuguese, lowercase, usually plural). A dashboard groups purchases by the categories of the list below, the level a client would buy a study on ("Cabelos" holds shampoos, hair dyes and hair straighteners).

For EVERY input pair, return exactly one mapping:
- categoryId: the id of the list category whose purchases a person clicking it expects to find. The category may sit in another segment than the raw label ("cafés" under bebidas goes to the coffee category in alimentação).
- categoryId "${NO_CATEGORY}" only when no category of the list fits, or the label does not say what the product is ("artigos diversos"). Never invent an id.
- reason: one short sentence when you pick "${NO_CATEGORY}" or move the label to another segment; null otherwise.

Echo rawSegment and rawCategory exactly as given.`;

const toCatalogLines = (catalog: readonly CatalogCategory[]) =>
  catalog
    .map(
      ({ id, label, segment, raw }) =>
        `- ${id} | ${label} | ${segment} | e.g. ${raw.join(", ")}`,
    )
    .join("\n");

export const buildUserPrompt = ({ rawCategories, catalog }: ProposeParams) => {
  const rawLines = rawCategories
    .map(
      ({ rawSegment, rawCategory, receipts }) =>
        `- ${rawSegment} | ${rawCategory} | ${receipts}`,
    )
    .join("\n");

  return `Category list (id | label | segment | raw labels it already covers):
${toCatalogLines(catalog)}

Pairs to map (segment | category | receipts):
${rawLines}`;
};

// The id is an enum of the list, so the model cannot answer outside it.
export const toJsonSchema = (catalog: readonly CatalogCategory[]) => {
  const mappingProperties = {
    rawSegment: { type: "string", enum: PRODUCT_SEGMENTS },
    rawCategory: { type: "string" },
    categoryId: {
      type: "string",
      enum: [...catalog.map(({ id }) => id), NO_CATEGORY],
    },
    reason: { type: ["string", "null"] },
  };

  return {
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
};

export const toOutputSchema = (catalog: readonly CatalogCategory[]) =>
  z.object({
    mappings: z.array(
      z.object({
        rawSegment: z.enum(PRODUCT_SEGMENTS),
        rawCategory: z.string().min(1),
        categoryId: z.enum([NO_CATEGORY, ...catalog.map(({ id }) => id)]),
        reason: z.string().nullable(),
      }),
    ),
  });
