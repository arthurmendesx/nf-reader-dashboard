import { z } from "zod";

import { PRODUCT_SEGMENTS } from "../../entities/Products/index.js";

import type { ClassifyParams } from "./definition.js";

// Examples here must never come from the ground truth, or the evaluation measures nothing.
export const SYSTEM_PROMPT = `You classify line items from Brazilian purchase receipts (NFC-e / CF-e) into a BRAND, a CATEGORY and a SEGMENT.

About the item description:
- It is written as the store prints it, in Portuguese: abbreviated, truncated (20 to 40 characters), almost always uppercase, with weight, volume and unit mixed in.
- Common abbreviations: AMAC = amaciante (fabric softener), ACHOC = achocolatado (chocolate drink mix), MARG = margarina, SAB = sabonete or sabao (soap).

BRAND rules:
- The brand as printed on the package, in lowercase (e.g. "camil", "pilao").
- brand = null for unbranded items: fresh produce, bakery, butcher, deli sliced at the counter, and bulk or per-kg items with no manufacturer.
- A flavour, line or variety is NOT a brand. E.g. in "IOGURTE LIQ MORANGO" the word MORANGO is a flavour; in "SORVETE NAPOLITANO" NAPOLITANO is a variety.
- When torn between two brands, pick the most likely one and lower the confidence.

CATEGORY rules:
- Use exactly one name from the list of existing categories, with the same spelling.
- {{CATEGORY_RULE}}

SEGMENT rules:
- The broad family the category belongs to, always one of: ${PRODUCT_SEGMENTS.join(", ")}.
- higiene: personal care and hygiene (toothpaste, deodorant, soap, toilet paper, diapers).
- limpeza: cleaning the house and clothes (detergent, bleach, fabric softener, trash bags).
- casa: household items that are neither food nor cleaning (batteries, light bulbs, kitchen utensils).
- saúde: medicines, vitamins and first aid. pet: pet food and pet care.
- outros: only when none of the others fits.
- The same category always gets the same segment.

Similar items already classified:
- They may be the same product written differently by another store, or just similar products.
- They are evidence, not the answer: check that brand and product type match the description before reusing them.

Confidence (0 to 1):
- 0.9 or more: brand and category are clear from the text itself.
- 0.7: an abbreviation had to be interpreted, with good certainty.
- 0.5 or less: a guess, based only on the similar items or on little information.`;

const CLOSED_RULE = "Never create a new category: pick the closest one in the list.";

const OPEN_RULE =
  "Create a new category (short, lowercase, in Portuguese, plural when it makes sense) only if none in the list fits.";

export const buildSystemPrompt = (isClosed: boolean) =>
  SYSTEM_PROMPT.replace("{{CATEGORY_RULE}}", isClosed ? CLOSED_RULE : OPEN_RULE);

export const buildUserPrompt = ({
  description,
  neighbours,
  categories,
}: ClassifyParams) => {
  const categoryLines = categories.length
    ? categories.map((category) => `- ${category}`).join("\n")
    : "(none yet)";

  const neighbourLines = neighbours.length
    ? neighbours
        .map(
          ({ description, brand, category, segment, score }) =>
            `- "${description}" -> brand: ${brand ?? "null"}, category: ${category}, segment: ${segment} (similarity ${score.toFixed(2)})`,
        )
        .join("\n")
    : "(none)";

  return `Item to classify: "${description}"

Existing categories:
${categoryLines}

Similar items already classified:
${neighbourLines}`;
};

// Strict JSON schema: in the closed run the enum makes any other category impossible. The
// segment is always closed.
export const buildJsonSchema = ({
  isClosed,
  categories,
}: Pick<ClassifyParams, "isClosed" | "categories">) => ({
  type: "object",
  additionalProperties: false,
  required: ["brand", "category", "segment", "confidence"],
  properties: {
    brand: { type: ["string", "null"] },
    category:
      isClosed && categories.length
        ? { type: "string", enum: categories }
        : { type: "string" },
    segment: { type: "string", enum: PRODUCT_SEGMENTS },
    confidence: { type: "number" },
  },
});

export const outputSchema = z.object({
  brand: z.string().nullable(),
  category: z.string().min(1),
  segment: z.enum(PRODUCT_SEGMENTS),
  confidence: z.number().min(0).max(1),
});
