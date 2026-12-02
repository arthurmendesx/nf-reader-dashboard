import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { paths } from "../config.js";
import { inject } from "../injectors/index.js";

import {
  type ClassifySummary,
  type RagDeps,
  classifyItems,
} from "./classifyItems.js";
import { evaluateRag } from "./evaluate.js";
import { getGroundTruthCategories, loadGroundTruth } from "./groundTruth.js";
import { resetCatalog } from "./resetCatalog.js";

// Local runner: in the app these become queue handler actions fed by the injector.
const createRagDeps = (): RagDeps => {
  const {
    PanelistsRepository,
    ProductsRepository,
    AIEmbeddingProvider,
    VectorStoreProvider,
    AIProductClassifierProvider,
  } = inject.provide(
    "PanelistsRepository",
    "ProductsRepository",
    "AIEmbeddingProvider",
    "VectorStoreProvider",
    "AIProductClassifierProvider",
  );

  return {
    panelists: PanelistsRepository,
    products: ProductsRepository,
    embedding: AIEmbeddingProvider,
    vectorStore: VectorStoreProvider,
    classifier: AIProductClassifierProvider,
    log: (message) => console.error(message),
  };
};

export const runRagClassify = async ({
  isClosed,
  limit,
  invoiceLimit,
  topK,
}: {
  isClosed: boolean;
  limit?: number;
  invoiceLimit?: number;
  topK?: number;
}) => {
  const summary = await classifyItems(
    {
      closedCategories: isClosed
        ? getGroundTruthCategories(loadGroundTruth())
        : undefined,
      limit,
      invoiceLimit,
      topK,
    },
    createRagDeps(),
  );

  // rag-eval prints these settings next to the accuracy
  await mkdir(dirname(paths.ragLastRun), { recursive: true });
  await writeFile(paths.ragLastRun, JSON.stringify(summary, null, 2));

  return summary;
};

export const runRagReset = () => resetCatalog(createRagDeps());

export const runRagEvaluate = async () => {
  const lastRun: ClassifySummary | undefined = existsSync(paths.ragLastRun)
    ? JSON.parse(readFileSync(paths.ragLastRun, "utf8"))
    : undefined;

  const { markdown } = await evaluateRag(
    loadGroundTruth(),
    createRagDeps(),
    lastRun,
  );

  const file = join(
    paths.out,
    `rag_eval_${new Date().toISOString().replace(/[:.]/g, "-")}.md`,
  );

  await mkdir(paths.out, { recursive: true });
  await writeFile(file, markdown);

  return { markdown, file };
};
