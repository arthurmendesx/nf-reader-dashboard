import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { paths } from "./config.js";
import { buildAnalytics } from "./analytics/build.js";
import { CATEGORY_IDS, NO_CATEGORY } from "./analytics/categoryCatalog.js";
import {
  compareCategoryMap,
  draftCategoryMap,
  publishCategoryMap,
} from "./analytics/categoryDraft.js";
import { backupTable, restoreTable } from "./backup/table.js";
import { mockPanel } from "./panel/mockPanel.js";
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
import { correctProduct } from "./rag/index.js";
import { importAiReceipts } from "./triage/importAiReceipts.js";
import { readReceipts } from "./triage/readReceipts.js";
import { backfillCompanies } from "./seed/companies.js";
import { seedPurchasedItems } from "./seed/purchasedItems.js";
import { inject } from "./injectors/index.js";
import { createInvoiceStore } from "./store/invoices.js";
import { createQueriedKeys } from "./store/queriedKeys.js";
import { batchSummary, dryRunSummary, servicesTable } from "./summary/index.js";

const USAGE = `Usage:
  pnpm pipeline run --batch 10 [--dryRun] [--onlyNoQr] [--budget 3.00] [--withBrasilApi] [--maxLlm 30]
            [--images batch.txt] [--prioritizeNonSupermarket] [--concurrency 3]
  pnpm pipeline importLegacy
  pnpm pipeline export
  pnpm pipeline seedItems  # normalized invoices -> DynamoDB (mock panelists)
  pnpm pipeline services   # table: state -> service/price/login
  pnpm pipeline ragClassify [--closed] [--invoices 10] [--limit 10] [--topK 5]
  pnpm pipeline ragEval    # ground truth vs catalog -> out/rag_eval_*.md
  pnpm pipeline ragReset   # deletes every PRODUCT and the vectors file
  pnpm pipeline productSet --product <cnpjRoot#code> --to <categoryId|none> [--subcategory <label>]
            # a person's correction: wins over the classifier and leaves the review queue
  pnpm pipeline serve       # HTTP routes + queue poller (LocalStack), for the web camera
  pnpm pipeline companiesBackfill  # COMPANY (BrasilAPI) for every redeemed store
  pnpm pipeline readReceipts --dir <images> --images <list.txt> --out <dir>  # AI transcription for photos without QR
  pnpm pipeline importAiReceipts --dir <triage dir>  # AI-read receipts with a valid key -> DynamoDB
  pnpm pipeline analyticsBuild  # DynamoDB + data/raw -> data/analytics/analytics.duckdb
  pnpm pipeline categoryMapPropose  # LLM maps raw labels not mapped yet -> CATEGORY_MAPPING (proposed)
  pnpm pipeline categoryMapSet --segment <raw> --category <raw> --to <categoryId>  # review correction
  pnpm pipeline categoryMapApprove  # after review: proposed -> approved
  pnpm pipeline categoryMapDraft  # every raw pair against the approved catalog -> draft map
  pnpm pipeline categoryMapCompare  # current vs draft snapshot: totals, pending, categories
  pnpm pipeline categoryMapPublish  # the draft replaces the live map (back up first)
  pnpm pipeline tableBackup  # every DynamoDB item -> data/backups/<table>-<time>.json
  pnpm pipeline tableRestore --file <backup>  # puts the items back (never deletes)
  pnpm pipeline mockPanel [--dryRun]  # mock profiles for the receipt volume; legacy owners -> mock panelists`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    batch: { type: "string", default: "10" },

    dryRun: { type: "boolean", default: false },
    onlyNoQr: { type: "boolean", default: false },

    budget: { type: "string" },
    withBrasilApi: { type: "boolean", default: false },

    maxLlm: { type: "string", default: "30" },
    concurrency: { type: "string", default: "3" },

    images: { type: "string" },
    prioritizeNonSupermarket: { type: "boolean", default: false },

    closed: { type: "boolean", default: false },
    limit: { type: "string" },
    invoices: { type: "string" },
    topK: { type: "string" },

    dir: { type: "string" },
    file: { type: "string" },
    out: { type: "string" },

    segment: { type: "string" },
    category: { type: "string" },
    to: { type: "string" },
    product: { type: "string" },
    subcategory: { type: "string" },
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
  const isDryRun = values.dryRun;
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
      shouldPrioritizeNonSupermarket: values.prioritizeNonSupermarket,

      batchSize:
        images && !process.argv.includes("--batch")
          ? images.length
          : Number(values.batch),

      dryRun: isDryRun,
      onlyWithoutQr: values.onlyNoQr,
      withBrasilApi: values.withBrasilApi,

      budget: values.budget ? Number(values.budget) : undefined,
      maxLlmCalls: Number(values.maxLlm),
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

  if (command === "importLegacy")
    console.log(JSON.stringify(await importLegacy(createDeps()), null, 2));
  else if (command === "services") console.log(servicesTable());
  else if (command === "export")
    console.log(
      JSON.stringify(await exportInvoices(createInvoiceStore().all()), null, 2),
    );
  else if (command === "seedItems")
    console.log(await seedPurchasedItems(createInvoiceStore()));
  else if (command === "ragClassify")
    console.log(
      await runRagClassify({
        isClosed: values.closed,
        limit: values.limit ? Number(values.limit) : undefined,
        invoiceLimit: values.invoices ? Number(values.invoices) : undefined,
        topK: values.topK ? Number(values.topK) : undefined,
      }),
    );
  else if (command === "ragReset") console.log(await runRagReset());
  else if (command === "productSet") {
    const [cnpjRoot, code] = values.product?.split("#") ?? [];

    if (!cnpjRoot || !code || !values.to)
      throw new Error("productSet needs --product <cnpjRoot#code> and --to <categoryId|none>");

    const { ProductsRepository, PanelistsRepository } = inject.provide(
      "ProductsRepository",
      "PanelistsRepository",
    );

    console.log(
      await correctProduct(
        {
          cnpjRoot,
          code,
          categoryId: z.enum([...CATEGORY_IDS, NO_CATEGORY]).parse(values.to),
          subcategory: values.subcategory,
        },
        { products: ProductsRepository, panelists: PanelistsRepository },
      ),
    );
  }
  else if (command === "ragEval") {
    const { markdown, file } = await runRagEvaluate();

    console.log(markdown);
    console.error(`saved to ${file}`);
  } else if (command === "run") await run();
  else if (command === "companiesBackfill")
    console.log(await backfillCompanies());
  else if (command === "readReceipts") {
    if (!values.dir || !values.images || !values.out)
      throw new Error("readReceipts needs --dir, --images and --out");

    console.log(
      await readReceipts({
        dir: values.dir,
        images: await readImageList(values.images),
        outDir: values.out,
      }),
    );
  } else if (command === "importAiReceipts") {
    if (!values.dir) throw new Error("importAiReceipts needs --dir");

    console.log(await importAiReceipts(values.dir));
  } else if (command === "analyticsBuild")
    console.log(JSON.stringify(await buildAnalytics(), null, 2));
  else if (command === "categoryMapPropose")
    console.log(await proposeCategoryMap());
  else if (command === "categoryMapApprove")
    console.log(await approveCategoryMap());
  else if (command === "categoryMapDraft")
    console.log(await draftCategoryMap());
  else if (command === "categoryMapCompare")
    console.log(JSON.stringify(await compareCategoryMap(), null, 2));
  else if (command === "categoryMapPublish")
    console.log(await publishCategoryMap());
  else if (command === "tableBackup") console.log(await backupTable());
  else if (command === "tableRestore") {
    if (!values.file) throw new Error("tableRestore needs --file");

    console.log(await restoreTable(values.file));
  } else if (command === "mockPanel")
    console.log(await mockPanel({ dryRun: values.dryRun }));
  else if (command === "categoryMapSet") {
    if (!values.segment || !values.category || !values.to)
      throw new Error(
        "categoryMapSet needs --segment, --category and --to <categoryId>",
      );

    console.log(
      await setCategoryMapping({
        rawSegment: z.enum(PRODUCT_SEGMENTS).parse(values.segment),
        rawCategory: values.category,
        categoryId: values.to,
      }),
    );
  } else if (command === "serve") {
    startServer();
    await startPoller();
  } else console.log(USAGE);
};

main().catch((error) => {
  console.error(`error: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
