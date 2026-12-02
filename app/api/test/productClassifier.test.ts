import { describe, expect, it } from "vitest";

import {
  buildJsonSchema,
  buildSystemPrompt,
  buildUserPrompt,
} from "../src/providers/aiProductClassifier/utils.js";
import type { ClassifyParams } from "../src/providers/aiProductClassifier/index.js";

const params: ClassifyParams = {
  description: "REFRIG X 2L",
  neighbours: [
    {
      description: "REFRIG X 350ML",
      brand: "x",
      category: "bebidas",
      segment: "bebidas",
      score: 0.91234,
    },
  ],
  categories: ["bebidas", "limpeza"],
  isClosed: true,
};

describe("classifier prompt", () => {
  it("lists the categories and the neighbours with their similarity", () => {
    const prompt = buildUserPrompt(params);

    expect(prompt).toContain('Item to classify: "REFRIG X 2L"');
    expect(prompt).toContain("- limpeza");
    expect(prompt).toContain(
      '- "REFRIG X 350ML" -> brand: x, category: bebidas, segment: bebidas (similarity 0.91)',
    );
  });

  it("says when there are no neighbours or categories yet", () => {
    const prompt = buildUserPrompt({ ...params, neighbours: [], categories: [] });

    expect(prompt).toContain("(none yet)");
    expect(prompt).toContain("(none)");
  });

  it("forbids new categories only in the closed run", () => {
    expect(buildSystemPrompt(true)).toContain("Never create a new category");
    expect(buildSystemPrompt(false)).toContain("Create a new category");
  });

  it("keeps the segment closed even in the open run", () => {
    const { properties } = buildJsonSchema({ isClosed: false, categories: [] });

    expect(properties.category).toEqual({ type: "string" });
    expect(properties.segment.enum).toContain("higiene");
  });
});

describe("classifier output schema", () => {
  it("restricts the category to the list in the closed run", () => {
    expect(buildJsonSchema(params).properties.category).toEqual({
      type: "string",
      enum: ["bebidas", "limpeza"],
    });
  });

  it("accepts any category in the open run", () => {
    expect(
      buildJsonSchema({ ...params, isClosed: false }).properties.category,
    ).toEqual({ type: "string" });
  });
});
