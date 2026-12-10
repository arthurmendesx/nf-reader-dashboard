import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { paths } from "./config.js";
import { buildAnalytics } from "./analytics/build.js";
import {
  approveCategoryMap,
  proposeCategoryMap,
  setCategoryMapping,
} from "./analytics/categoryMap.js";
import { PRODUCT_SEGMENTS } from "./entities/Products/index.js";
import { exportInvoices } from "./export/exportInvoices.js";
import { startPoller, startServer } from "./local/index.js";
import { importLegacy } from "./legacy/importLegacy.js";
import { type Deps, runBatch } from "./orchestrator/index.js";
import { runRagClassify, runRagEvaluate, runRagReset } from "./rag/commands.js";
import { importAiReceipts } from "./triage/importAiReceipts.js";
import { readReceipts } from "./triage/readReceipts.js";
import { backfillCompanies } from "./seed/companies.js";
import { seedPurchasedItems } from "./seed/purchasedItems.js";
import { inject } from "./injectors/index.js";
import { createInvoiceStore } from "./store/invoices.js";
import { createQueriedKeys } from "./store/queriedKeys.js";
import { batchSummary, dryRunSummary, servicesTable } from "./summary/index.js";

const USAGE = `Usage:
  pnpm pipeline run --batch 10 [--dry-run] [--only-no-qr] [--budget 3.00] [--with-brasilapi] [--max-llm 30]
            [--images batch.txt] [--prioritize-non-supermarket] [--concurrency 3]
  pnpm pipeline import-legacy
  pnpm pipeline export
  pnpm pipeline seed-items  # normalized invoices -> DynamoDB (mock panelists)
  pnpm pipeline services   # table: state -> service/price/login
  pnpm pipeline rag-classify [--closed] [--invoices 10] [--limit 10] [--top-k 5]
  pnpm pipeline rag-eval    # ground truth vs catalog -> out/rag_eval_*.md
  pnpm pipeline rag-reset   # deletes every PRODUCT and the vectors file
  pnpm pipeline serve       # HTTP routes + queue poller (LocalStack), for the web camera
  pnpm pipeline companies-backfill  # COMPANY (BrasilAPI) for every redeemed store
  pnpm pipeline read-receipts --dir <images> --images <list.txt> --out <dir>  # AI transcription for photos without QR
  pnpm pipeline import-ai-receipts --dir <triage dir>  # AI-read receipts with a valid key -> DynamoDB
  pnpm pipeline analytics-build  # DynamoDB + data/raw -> data/analytics/analytics.duckdb
  pnpm pipeline category-map-propose  # LLM maps raw labels not mapped yet -> CATEGORY_MAPPING (proposed)
  pnpm pipeline category-map-set --segment <raw> --category <raw> --to <categoryId>  # review correction
  pnpm pipeline category-map-approve  # after review: proposed -> approved`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    batch: { type: "string", default: "10" },

    "dry-run": { type: "boolean", default: false },
    "only-no-qr": { type: "boolean", default: false },

    budget: { type: "string" },
    "with-brasilapi": { type: "boolean", default: false },

    "max-llm": { type: "string", default: "30" },
    concurrency: { type: "string", default: "3" },

    images: { type: "string" },
    "prioritize-non-supermarket": { type: "boolean", default: false },

    closed: { type: "boolean", default: false },
    limit: { type: "string" },
    invoices: { type: "string" },
    "top-k": { type: "string" },

    dir: { type: "string" },
    out: { type: "string" },

    segment: { type: "string" },
    category: { type: "string" },
    to: { type: "string" },
  },
});

const createDeps = (): Deps => ({
  invoices: createInvoiceStore(),
  queriedKeys: createQueriedKeys(),
  brasilApi: inject.provide("BrasilApiProvider").BrasilApiProvider,
  log: (message) => console.error(message),
});

const readImageList = async (file: string) =>
  (await readFile(file, "utf8"))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

const run = async () => {
  const isDryRun = values["dry-run"];
  const deps = createDeps();
  const token = process.env.INFOSIMPLES_TOKEN;

  if (!isDryRun) {
    if (!token) throw new Error("INFOSIMPLES_TOKEN is not set (.env)");

    if (!process.env.OPENAI_API_KEY)
      throw new Error("OPENAI_API_KEY is not set (.env)");

    const { InfosimplesProvider, AIKeyReaderProvider } = inject.provide(
      "InfosimplesProvider",
      "AIKeyReaderProvider",
    );

    deps.infosimples = InfosimplesProvider;
    deps.keyReader = AIKeyReaderProvider;
  }

  const images = values.images ? await readImageList(values.images) : undefined;

  const result = await runBatch(
    {
      images,
      shouldPrioritizeNonSupermarket: values["prioritize-non-supermarket"],

      batchSize:
        images && !process.argv.includes("--batch")
          ? images.length
          : Number(values.batch),

      dryRun: isDryRun,
      onlyWithoutQr: values["only-no-qr"],
      withBrasilApi: values["with-brasilapi"],

      budget: values.budget ? Number(values.budget) : undefined,
      maxLlmCalls: Number(values["max-llm"]),
      concurrency: Number(values.concurrency),
    },
    deps,
    token,
  );

  const text = isDryRun
    ? dryRunSummary(result)
    : batchSummary(result, deps.invoices.all());

  console.log(text);

  if (!isDryRun) {
    await mkdir(paths.out, { recursive: true });

    await writeFile(
      join(paths.out, `batch_${result.batchId}_summary.md`),
      text,
    );
  }
};

const main = async () => {
  const [command] = positionals;

  if (command === "import-legacy")
    console.log(JSON.stringify(await importLegacy(createDeps()), null, 2));
  else if (command === "services") console.log(servicesTable());
  else if (command === "export")
    console.log(
      JSON.stringify(await exportInvoices(createInvoiceStore().all()), null, 2),
    );
  else if (command === "seed-items")
    console.log(await seedPurchasedItems(createInvoiceStore()));
  else if (command === "rag-classify")
    console.log(
      await runRagClassify({
        isClosed: values.closed,
        limit: values.limit ? Number(values.limit) : undefined,
        invoiceLimit: values.invoices ? Number(values.invoices) : undefined,
        topK: values["top-k"] ? Number(values["top-k"]) : undefined,
      }),
    );
  else if (command === "rag-reset") console.log(await runRagReset());
  else if (command === "rag-eval") {
    const { markdown, file } = await runRagEvaluate();

    console.log(markdown);
    console.error(`saved to ${file}`);
  } else if (command === "run") await run();
  else if (command === "companies-backfill")
    console.log(await backfillCompanies());
  else if (command === "read-receipts") {
    if (!values.dir || !values.images || !values.out)
      throw new Error("read-receipts needs --dir, --images and --out");

    console.log(
      await readReceipts({
        dir: values.dir,
        images: await readImageList(values.images),
        outDir: values.out,
      }),
    );
  } else if (command === "import-ai-receipts") {
    if (!values.dir) throw new Error("import-ai-receipts needs --dir");

    console.log(await importAiReceipts(values.dir));
  } else if (command === "analytics-build")
    console.log(JSON.stringify(await buildAnalytics(), null, 2));
  else if (command === "category-map-propose") console.log(await proposeCategoryMap());
  else if (command === "category-map-approve") console.log(await approveCategoryMap());
  else if (command === "category-map-set") {
    if (!values.segment || !values.category || !values.to)
      throw new Error("category-map-set needs --segment, --category and --to <categoryId>");

    console.log(
      await setCategoryMapping({
        rawSegment: z.enum(PRODUCT_SEGMENTS).parse(values.segment),
        rawCategory: values.category,
        categoryId: values.to,
      }),
    );
  }
  else if (command === "serve") {
    startServer();
    await startPoller();
  }
  else console.log(USAGE);
};

main().catch((error) => {
  console.error(`error: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
