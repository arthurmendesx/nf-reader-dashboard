import { FINAL_STATUSES, type Invoice } from "../types.js";
import { mapWithLimit } from "../util.js";

import { checkBrasilApi } from "./checkBrasilApi.js";
import { type LlmUsage, prepareKey } from "./prepareKey.js";
import {
  PRIORITIZATION_POOL_FACTOR,
  prioritizeNonSupermarket,
} from "./prioritize.js";
import { type QueryState, queryInfosimples } from "./queryInfosimples.js";
import { registerImages } from "./registerImages.js";
import type { BatchOptions, BatchResult, Deps } from "./types.js";

const isFinal = (invoice: Invoice) => FINAL_STATUSES.includes(invoice.status);

// Already prepared invoices first (resuming), then the rest in file-name order; or exactly the chosen images.
const selectCandidates = (
  { invoices }: Deps,
  options: BatchOptions,
  discarded: Invoice[],
) => {
  if (options.images) {
    const unknownImages = options.images.filter(
      (image) => !invoices.get(image),
    );

    if (unknownImages.length)
      throw new Error(
        `images not in the folder/registry: ${unknownImages.join(", ")}`,
      );

    const chosen = options.images.flatMap((image) => invoices.get(image) ?? []);

    discarded.push(...chosen.filter(isFinal));

    return chosen.filter((invoice) => !isFinal(invoice));
  }

  const weight = (invoice: Invoice) =>
    invoice.status === "ready" ? 0 : invoice.status === "validated" ? 1 : 2;

  return invoices
    .all()
    .filter((invoice) => !isFinal(invoice))
    .sort((a, b) => weight(a) - weight(b) || a.image.localeCompare(b.image));
};

export const runBatch = async (
  options: BatchOptions,
  deps: Deps,
  token?: string,
): Promise<BatchResult> => {
  const { invoices, log } = deps;

  if (options.shouldIngest !== false) await registerImages(deps);

  const batchId = options.dryRun
    ? 0
    : Math.max(0, ...invoices.all().map((invoice) => invoice.batch ?? 0)) + 1;

  const result: BatchResult = {
    batchId,

    invoices: [],
    discarded: [],

    pendingLlmCount: 0,
    pendingBrasilApiImages: [],

    infosimplesSpend: 0,
    stopReason: "",
  };

  const llmUsage: LlmUsage = { calls: 0, pending: 0 };

  const candidates = selectCandidates(deps, options, result.discarded);

  const target = options.shouldPrioritizeNonSupermarket
    ? options.batchSize * PRIORITIZATION_POOL_FACTOR
    : options.batchSize;

  // Phase A: until `target` invoices with a valid, new and routable key are found
  const reservedKeys = new Set<string>();
  let cursor = 0;

  while (result.invoices.length < target && cursor < candidates.length) {
    const slice = candidates.slice(
      cursor,
      cursor + (target - result.invoices.length),
    );

    cursor += slice.length;

    const countsForBatch = await mapWithLimit(
      slice,
      options.concurrency,
      async (invoice) => {
        try {
          return await prepareKey(invoice, options, deps, llmUsage);
        } catch (error) {
          log?.(
            `error preparing ${invoice.image}: ${(error as Error).message}`,
          );

          return false;
        }
      },
    );

    slice.forEach((invoice, i) => {
      if (
        countsForBatch[i] &&
        invoice.accessKey &&
        !reservedKeys.has(invoice.accessKey)
      ) {
        reservedKeys.add(invoice.accessKey);
        result.invoices.push(invoice);
      } else if (!["registered", "validated", "ready"].includes(invoice.status))
        result.discarded.push(invoice);
    });
  }

  result.pendingLlmCount = llmUsage.pending;

  if (options.shouldPrioritizeNonSupermarket)
    result.invoices = await prioritizeNonSupermarket(
      result.invoices,
      options,
      deps,
    );

  if (!options.dryRun) {
    for (const invoice of result.invoices) invoice.batch = batchId;

    invoices.saveMany(result.invoices);
  }

  // Phase B: BrasilAPI -> eligibility -> (real run) LLM total -> Infosimples -> normalization
  const state: QueryState = {
    spend: 0,
    inFlight: 0,
    isStopped: false,
    blockedStates: new Set(),
  };

  await mapWithLimit(
    result.invoices,
    Math.min(options.concurrency, 2),
    async (invoice) => {
      if (!invoice.accessKey) return;

      if (invoice.status === "validated" || invoice.status === "ready")
        await checkBrasilApi(invoice, options, deps, result);

      if (options.dryRun || invoice.status !== "ready") return;
      if (!token) throw new Error("INFOSIMPLES_TOKEN is not set (.env)");
      await queryInfosimples(invoice, options, deps, result, state);
    },
  );

  result.infosimplesSpend = state.spend;

  return result;
};
