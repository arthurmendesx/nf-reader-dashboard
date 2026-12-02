import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";

import { paths } from "../../config.js";

import type {
  IVectorStoreProvider,
  VectorMatch,
  VectorStoreOptions,
} from "./definition.js";
import { cosineSimilarity } from "./utils.js";

// One JSON line per upsert, the last line of an id wins. Appending keeps each write
// small: rewriting a single JSON file would copy every vector (~30 KB each) on every save.
export class VectorStoreProvider implements IVectorStoreProvider {
  private vectorMap: Map<string, number[]> | null = null;

  private file;

  constructor({ file = paths.vectors }: VectorStoreOptions = {}) {
    this.file = file;
  }

  private async load() {
    if (this.vectorMap) return this.vectorMap;

    this.vectorMap = new Map();

    if (!existsSync(this.file)) return this.vectorMap;

    for (const line of (await readFile(this.file, "utf8")).split("\n")) {
      if (!line.trim()) continue;

      try {
        const { id, vector } = JSON.parse(line);

        this.vectorMap.set(id, vector);
      } catch {
        // a line cut by a crash: that vector is simply missing
      }
    }

    return this.vectorMap;
  }

  async upsert(id: string, vector: number[]) {
    const vectorMap = await this.load();

    await mkdir(dirname(this.file), { recursive: true });
    await appendFile(this.file, `${JSON.stringify({ id, vector })}\n`);

    vectorMap.set(id, vector);
  }

  async findNearest(vector: number[], topK: number): Promise<VectorMatch[]> {
    const vectorMap = await this.load();

    return [...vectorMap]
      .map(([id, stored]) => ({ id, score: cosineSimilarity(vector, stored) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  async clear() {
    await rm(this.file, { force: true });

    this.vectorMap = new Map();
  }
}
