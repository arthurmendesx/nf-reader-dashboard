import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  VectorStoreProvider,
  cosineSimilarity,
} from "../src/providers/vectorStore/index.js";

const createStore = () =>
  new VectorStoreProvider({
    file: join(mkdtempSync(join(tmpdir(), "vectors-")), "vectors.jsonl"),
  });

describe("cosineSimilarity", () => {
  it("is 1 for the same direction and 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([1, 0], [2, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it("is 0 for a zero vector instead of NaN", () => {
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });
});

describe("VectorStoreProvider", () => {
  it("returns the nearest vectors first", async () => {
    const store = createStore();

    await store.upsert("far", [0, 1, 0]);
    await store.upsert("near", [0.9, 0.1, 0]);
    await store.upsert("same", [1, 0, 0]);

    const matches = await store.findNearest([1, 0, 0], 2);

    expect(matches.map(({ id }) => id)).toEqual(["same", "near"]);
  });

  it("persists across instances and the last upsert of an id wins", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "vectors-")), "v.jsonl");

    await new VectorStoreProvider({ file }).upsert("a", [1, 0]);
    await new VectorStoreProvider({ file }).upsert("a", [0, 1]);

    const [match] = await new VectorStoreProvider({ file }).findNearest(
      [0, 1],
      1,
    );

    expect(match).toEqual({ id: "a", score: 1 });
  });

  it("is empty after clear", async () => {
    const store = createStore();

    await store.upsert("a", [1, 0]);
    await store.clear();

    expect(await store.findNearest([1, 0], 5)).toEqual([]);
  });
});
