import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { imagePath, prepareImage } from "../steps/ingestion.js";
import {
  buildChecks,
  isEmptyAnswer,
  normalizeInvoice,
} from "../steps/normalize.js";
import { route } from "../steps/routing.js";

import {
  BILLED_CODES,
  STOP_CODES,
  UNIFIED_FALLBACK_CODES,
  stripConsumerData,
} from "../providers/infosimples/index.js";

import { AVERAGE_INFOSIMPLES_PRICE, paths } from "../config.js";
import type { Invoice } from "../types.js";

import type { BatchOptions, BatchResult, Deps } from "./types.js";

export type QueryState = {
  spend: number;
  inFlight: number;
  isStopped: boolean;
  blockedStates: Set<string>;
};

const applyNormalization = (
  invoice: Invoice,
  data: Record<string, unknown>,
) => {
  const normalized = normalizeInvoice(data);

  normalized.accessKey = invoice.accessKey ?? "";
  invoice.normalized = normalized;

  invoice.checks = buildChecks(
    normalized,
    normalized.accessKey,
    invoice.llm?.total ?? null,
    invoice.keySource === "llm" ? invoice.llm?.rereadKey : undefined,
  );

  invoice.status = "normalized";
};

// Invoices without QR have no total yet: the LLM reads total and key again before the paid query.
const readLlmTotal = async (invoice: Invoice, { keyReader, log }: Deps) => {
  if (
    invoice.keySource !== "llm" ||
    !invoice.llm ||
    invoice.llm.total !== null ||
    !keyReader
  )
    return;

  try {
    const reading = await keyReader.readKeyAndTotal(
      await prepareImage(imagePath(invoice.image)),
    );

    invoice.llm = {
      ...invoice.llm,

      total: reading.total,
      rereadKey: reading.accessKey,
      confidence: reading.confidence,

      inputTokens: reading.inputTokens,
      outputTokens: reading.outputTokens,
      costUsd: reading.costUsd,

      latencyMs: reading.latencyMs,
    };
  } catch (error) {
    log?.(`LLM total failed for ${invoice.image}: ${(error as Error).message}`);
  }
};

// Step 8 (Infosimples) and 9 (normalization) for an invoice in 'ready'.
export const queryInfosimples = async (
  invoice: Invoice,
  options: BatchOptions,
  deps: Deps,
  result: BatchResult,
  state: QueryState,
) => {
  const { invoices, queriedKeys, infosimples, log } = deps;

  if (!infosimples) throw new Error("INFOSIMPLES_TOKEN is not set (.env)");

  const accessKey = invoice.accessKey ?? "";
  const stateCode = accessKey.slice(0, 2);

  if (state.blockedStates.has(stateCode)) {
    invoice.status = "skipped";
    invoice.skipReason = "state_requires_login";
    invoices.save(invoice);

    return;
  }

  if (state.isStopped) return;

  if (
    options.budget !== undefined &&
    state.spend + state.inFlight * AVERAGE_INFOSIMPLES_PRICE >= options.budget
  ) {
    result.stopReason ||= `budget of ${options.budget.toFixed(2)} reached`;

    return;
  }

  state.inFlight++;

  try {
    await readLlmTotal(invoice, deps);

    const invoiceRoute = route(accessKey);

    if (invoiceRoute.type === "skip") {
      invoice.status = "skipped";
      invoice.skipReason = invoiceRoute.reason;
      invoices.save(invoice);

      return;
    }

    const call = async (service: string) => {
      const { response, attempts } = await infosimples.query(
        service,
        invoiceRoute.paramName,
        accessKey,
      );

      const price =
        response.header?.price == null ? null : Number(response.header.price);

      const billable = Boolean(response.header?.billable);

      queriedKeys.register({
        accessKey,
        service,

        code: response.code,
        billable,
        price,

        image: invoice.image,
        timestamp: new Date().toISOString(),
      });

      if (billable && price) state.spend += price;

      invoice.calls.push({ service, code: response.code, billable, price });

      return { response, attempts, service, price, billable };
    };

    invoice.calls = [];

    let last = await call(invoiceRoute.service);

    // unified fallback only after an UNBILLED code (609/617/618), once
    if (
      invoiceRoute.fallback &&
      UNIFIED_FALLBACK_CODES.has(last.response.code) &&
      !last.billable &&
      !BILLED_CODES.has(last.response.code)
    ) {
      log?.(
        `${invoice.image}: ${invoiceRoute.service} returned ${last.response.code}; trying ${invoiceRoute.fallback}`,
      );

      last = await call(invoiceRoute.fallback);
    }

    const { response, attempts, price, billable, service } = last;

    invoice.service = service;

    const { cleaned, hasCpf } = stripConsumerData(response);
    const rawDir = deps.rawDir ?? paths.raw;
    const isEmpty = isEmptyAnswer(response);

    // An empty 200 is not kept: the replay would serve it forever instead of querying again.
    if (!isEmpty) {
      await mkdir(rawDir, { recursive: true });

      await writeFile(
        join(rawDir, `${accessKey}.json`),
        JSON.stringify(cleaned, null, 1),
      );
    }

    invoice.hasCpf = hasCpf;

    invoice.infosimples = {
      code: response.code,
      codeMessage: response.code_message ?? "",

      billable,
      price,

      elapsedMs: response.header?.elapsed_time_in_milliseconds ?? null,
      attempts,
    };

    // an unbilled answer without data (609, 603...) or an empty 200 can be tried again later
    invoice.status =
      !isEmpty && (billable || response.code === 200) ? "queried" : "ready";

    if (response.code === 606) state.blockedStates.add(stateCode);

    if (STOP_CODES.has(response.code)) {
      state.isStopped = true;
      result.stopReason = `code ${response.code} (${response.code_message}): authentication/access. Batch stopped.`;
    }

    const data = (cleaned as { data?: unknown[] }).data?.[0];

    if (response.code === 200 && data && !isEmpty)
      applyNormalization(invoice, data as Record<string, unknown>);

    invoices.save(invoice);
  } finally {
    state.inFlight--;
  }
};
