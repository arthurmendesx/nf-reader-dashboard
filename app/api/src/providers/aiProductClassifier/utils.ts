import { z } from "zod";

import {
  type CatalogCategory,
  CATEGORY_IDS,
  NO_CATEGORY,
} from "../../analytics/categoryCatalog.js";

import type { ClassifyParams } from "./definition.js";

// Examples here must never come from the ground truth, or the evaluation measures nothing.
export const SYSTEM_PROMPT = `You classify line items from Brazilian purchase receipts (NFC-e / CF-e) into a BRAND, a CATEGORY and a SUBCATEGORY.

About the item description:
- It is written as the store prints it, in Portuguese: abbreviated, truncated (20 to 40 characters), almost always uppercase, with weight, volume and unit mixed in.
- Common abbreviations: AMAC = amaciante (fabric softener), ACHOC = achocolatado (chocolate drink mix), MARG = margarina, SAB = sabonete or sabao (soap).

BRAND rules:
- The brand as printed on the package, in lowercase (e.g. "camil", "pilao").
- brand = null for unbranded items: fresh produce, bakery, butcher, deli sliced at the counter, and bulk or per-kg items with no manufacturer.
- A flavour, line or variety is NOT a brand. E.g. in "IOGURTE LIQ MORANGO" the word MORANGO is a flavour; in "SORVETE NAPOLITANO" NAPOLITANO is a variety.
- When torn between two brands, pick the most likely one and lower the confidence.

CATEGORY rules:
- categoryId: the id of the category in the closed list where a person browsing would look for this item. Each line shows the id, its segment and the subcategories already in it.
- categoryId "${NO_CATEGORY}" only when no category of the list fits, or the description does not say what the product is. Never invent an id.

SUBCATEGORY rules:
- The finer product type inside the category (e.g. "xampus" inside hair care), lowercase, in Portuguese.
- Use exactly one existing subcategory (after each category, or in the list of others), with the same spelling.
- {{SUBCATEGORY_RULE}}

Similar items already classified:
- They may be the same product written differently by another store, or just similar products.
- They are evidence, not the answer: check that brand and product type match the description before reusing them.

Confidence (0 to 1):
- 0.9 or more: brand, category and subcategory are clear from the text itself.
- 0.7: an abbreviation had to be interpreted, with good certainty.
- 0.5 or less: a guess, based only on the similar items or on little information.`;

const CLOSED_RULE = "Never create a new subcategory: pick the closest one in the list.";

const OPEN_RULE =
  "Create a new subcategory (short, lowercase, in Portuguese, plural when it makes sense) only if none in the list fits.";

export const buildSystemPrompt = (isClosed: boolean) =>
  SYSTEM_PROMPT.replace("{{SUBCATEGORY_RULE}}", isClosed ? CLOSED_RULE : OPEN_RULE);

const labelOf = (pair: string) => pair.split("|")[1];

// Each existing subcategory is listed once: under the category that covers it, or with the
// others. Two separate lists (category examples and every label) repeated most labels.
const toCatalogLines = (catalog: readonly CatalogCategory[], subcategories: string[]) => {
  const existing = new Set(subcategories);
  const covered = new Set(catalog.flatMap(({ raw }) => raw.map(labelOf)));

  const categoryLines = catalog.map(({ id, segment, raw }) => {
    const labels = [...new Set(raw.map(labelOf))].filter((label) => existing.has(label));

    return `- ${id} (${segment})${labels.length ? `: ${labels.join(", ")}` : ""}`;
  });

  const others = subcategories.filter((label) => !covered.has(label));

  return { categoryLines: categoryLines.join("\n"), others };
};

export const buildUserPrompt = ({
  description,
  neighbours,
  catalog,
  subcategories,
}: ClassifyParams) => {
  const { categoryLines, others } = toCatalogLines(catalog, subcategories);

  const neighbourLines = neighbours.length
    ? neighbours
        .map(
          ({ description, brand, categoryId, subcategory, score }) =>
            `- "${description}" -> brand: ${brand ?? "null"}, categoryId: ${categoryId ?? "(not set)"}, subcategory: ${subcategory} (similarity ${score.toFixed(2)})`,
        )
        .join("\n")
    : "(none)";

  return `Item to classify: "${description}"

Category list (id (segment): existing subcategories):
${categoryLines}

Other existing subcategories: ${others.length ? others.join(", ") : "(none)"}

Similar items already classified:
${neighbourLines}`;
};

// Strict JSON schema: the category is always an id of the list. In the closed run the enum
// also makes any other subcategory impossible.
export const buildJsonSchema = ({
  isClosed,
  catalog,
  subcategories,
}: Pick<ClassifyParams, "isClosed" | "catalog" | "subcategories">) => ({
  type: "object",
  additionalProperties: false,
  required: ["brand", "categoryId", "subcategory", "confidence"],
  properties: {
    brand: { type: ["string", "null"] },
    categoryId: { type: "string", enum: [...catalog.map(({ id }) => id), NO_CATEGORY] },
    subcategory:
      isClosed && subcategories.length
        ? { type: "string", enum: subcategories }
        : { type: "string" },
    confidence: { type: "number" },
  },
});

export const outputSchema = z.object({
  brand: z.string().nullable(),
  categoryId: z.enum([...CATEGORY_IDS, NO_CATEGORY]),
  subcategory: z.string().min(1),
  confidence: z.number().min(0).max(1),
});
