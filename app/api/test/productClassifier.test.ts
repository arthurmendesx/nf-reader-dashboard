import { describe, expect, it } from "vitest";

import {
  buildJsonSchema,
  buildSystemPrompt,
  buildUserPrompt,
  outputSchema,
} from "../src/providers/aiProductClassifier/utils.js";
import type { ClassifyParams } from "../src/providers/aiProductClassifier/index.js";

const params: ClassifyParams = {
  description: "REFRIG X 2L",
  neighbours: [
    {
      description: "REFRIG X 350ML",
      brand: "x",
      categoryId: "refrigerantes",
      subcategory: "colas",
      score: 0.91234,
    },
  ],
  catalog: [
    { id: "refrigerantes", label: "Refrigerantes", segment: "bebidas", raw: ["bebidas|refrigerantes"] },
    { id: "detergentes", label: "Detergentes", segment: "limpeza", raw: ["limpeza|detergentes"] },
  ],
  subcategories: ["refrigerantes", "detergentes", "colas"],
  isClosed: true,
};

describe("classifier prompt", () => {
  it("lists each subcategory once: under its category, or with the others", () => {
    const prompt = buildUserPrompt(params);

    expect(prompt).toContain('Item to classify: "REFRIG X 2L"');
    expect(prompt).toContain("- refrigerantes (bebidas): refrigerantes");
    expect(prompt).toContain("- detergentes (limpeza): detergentes");
    expect(prompt).toContain("Other existing subcategories: colas");
    expect(prompt).toContain(
      '- "REFRIG X 350ML" -> brand: x, categoryId: refrigerantes, subcategory: colas (similarity 0.91)',
    );
  });

  it("says when a neighbour predates the closed list, and when nothing exists yet", () => {
    const prompt = buildUserPrompt({
      ...params,
      neighbours: [{ ...params.neighbours[0], categoryId: null }],
      subcategories: [],
    });

    expect(prompt).toContain("categoryId: (not set)");
    expect(prompt).toContain("- refrigerantes (bebidas)\n");
    expect(prompt).toContain("Other existing subcategories: (none)");
    expect(buildUserPrompt({ ...params, neighbours: [] })).toContain("(none)");
  });

  it("forbids new subcategories only in the closed run", () => {
    expect(buildSystemPrompt(true)).toContain("Never create a new subcategory");
    expect(buildSystemPrompt(false)).toContain("Create a new subcategory");
  });
});

describe("classifier output schema", () => {
  it("always restricts the category to the list, plus none", () => {
    const { properties } = buildJsonSchema({ ...params, isClosed: false });

    expect(properties.categoryId.enum).toEqual(["refrigerantes", "detergentes", "none"]);
    expect(properties.subcategory).toEqual({ type: "string" });
  });

  it("restricts the subcategory to the list in the closed run", () => {
    expect(buildJsonSchema(params).properties.subcategory).toEqual({
      type: "string",
      enum: ["refrigerantes", "detergentes", "colas"],
    });
  });

  it("rejects an id outside the catalog", () => {
    const answer = { brand: null, subcategory: "colas", confidence: 0.9 };

    expect(outputSchema.safeParse({ ...answer, categoryId: "refrigerantes" }).success).toBe(true);
    expect(outputSchema.safeParse({ ...answer, categoryId: "inventada" }).success).toBe(false);
  });
});
