import { resolve } from "node:path";

import "dotenv/config";

const root = resolve(import.meta.dirname, "..");

export const paths = {
  root,

  data: resolve(root, "data"),
  raw: resolve(root, "data/raw"),
  cache: resolve(root, "data/cache"),
  out: resolve(root, "out"),

  invoices: resolve(root, "data/invoices.json"),
  queriedKeys: resolve(root, "data/queried_keys.jsonl"),
  brasilApiCache: resolve(root, "data/cache/brasilapi.json"),
  vectors: resolve(root, "data/rag/vectors.jsonl"),
  groundTruth: resolve(root, "data/rag/ground_truth.json"),
  ragLastRun: resolve(root, "data/rag/last_run.json"),

  images: process.env.IMAGES_DIR ?? resolve(root, "../../../nf/nf/nfs"),
  legacy: resolve(root, "../../../nf/exploratorio"),
};

// Defaults point at the LocalStack stack (`serverless deploy --stage local`).
export const dynamo = {
  table: process.env.DYNAMO_TABLE ?? "nf-tests-local-table",
  endpoint: process.env.DYNAMO_ENDPOINT ?? "http://localhost:4566",
};

export const sqs = {
  endpoint: process.env.SQS_ENDPOINT ?? "http://localhost:4566",
};

// One URL per queue target; the events pick their target in providers/async/config.
export const queues = {
  pipeline:
    process.env.PIPELINE_QUEUE_URL ??
    "http://localhost:4566/000000000000/nf-tests-local-pipeline-queue",
};

// The queue flow only replays responses saved by earlier paid queries: no paid call while 603 is open.
export const infosimples = {
  replayDir:
    process.env.INFOSIMPLES_REPLAY_DIR ??
    resolve(root, "../../../nf/exploratorio/pipeline-ts/data/raw"),
};

export const HTTP_PORT = Number(process.env.HTTP_PORT ?? 3333);

// Adjusted rule: models 65 and 59, no age limit.
export const KEY_RULE = { models: ["59", "65"] as readonly string[] };

// CNAE prefixes the (simulated) eligibility step would discard. Empty: only flags, never skips.
export const EXCLUDED_CNAES: string[] = [];

export const LLM_QR_READER_MODEL = "gpt-6.2-sol";

// ESTIMATE (USD per 1M tokens), not confirmed on the official pricing page.
export const LLM_QR_READER_PRICE = { input: 2.0, output: 10.0 };

export const AVERAGE_INFOSIMPLES_PRICE = 0.25;

export const BRASILAPI_INTERVAL_MS = 4000;

export const INFOSIMPLES_TIMEOUT_MS = 330_000;

export const EMBEDDING_MODEL = "text-embedding-3-small";

// Cheaper text model first; gpt-6.2-sol is the comparison run.
export const LLM_CLASSIFIER_MODEL = "gpt-6-luna";

// Neighbours sent to the classifier, and the score below which a neighbour is noise.
export const RAG_TOP_K = 5;
export const RAG_MIN_SIMILARITY = 0.3;

// Below this confidence the product is flagged for human review.
export const REVIEW_THRESHOLD = 0.7;
