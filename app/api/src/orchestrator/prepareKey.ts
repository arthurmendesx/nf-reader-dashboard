import { imagePath, prepareImage } from "../steps/ingestion.js";
import { readQr } from "../steps/qr.js";
import { route } from "../steps/routing.js";
import { validateKey } from "../steps/validateKey.js";

import { KEY_RULE } from "../config.js";
import type { Invoice } from "../types.js";

import type { BatchOptions, Deps } from "./types.js";

export type LlmUsage = { calls: number; pending: number };

const setLlmReading = (invoice: Invoice, llm: NonNullable<Invoice["llm"]>) => {
  invoice.llm = llm;
  invoice.accessKey ??= llm.accessKey;

  if (invoice.keySource === null) invoice.keySource = "llm";
};

const skip = ({ invoices }: Deps, invoice: Invoice, reason: string) => {
  invoice.status = "skipped";
  invoice.skipReason = reason;
  invoices.save(invoice);

  return false;
};

// Steps 2 to 5 plus routing: returns whether the invoice counts for the batch.
export const prepareKey = async (
  invoice: Invoice,
  options: BatchOptions,
  deps: Deps,
  llmUsage: LlmUsage,
): Promise<boolean> => {
  const { invoices, queriedKeys, keyReader } = deps;

  if (invoice.status === "validated" || invoice.status === "ready") {
    if (queriedKeys.has(invoice.accessKey ?? "")) return false;

    // resuming: the routing may have changed since the last run
    const resumedRoute = route(invoice.accessKey ?? "");

    if (resumedRoute.type === "skip")
      return skip(deps, invoice, resumedRoute.reason);

    if (invoice.service !== resumedRoute.service) {
      invoice.service = resumedRoute.service;
      invoices.save(invoice);
    }

    return true;
  }

  // 2. QR (local, free)
  if (invoice.qr === null) {
    const { accessKey, method } = await readQr(
      await prepareImage(imagePath(invoice.image)),
    );

    invoice.qr = { wasRead: Boolean(accessKey), method };

    if (accessKey) {
      invoice.accessKey = accessKey;
      invoice.keySource = "qr";
    }

    invoices.save(invoice);
  }

  if (options.onlyWithoutQr && invoice.qr.wasRead) return false;

  // 3. key by the LLM (only if the QR failed); a round 2 reading is reused before calling OpenAI
  if (!invoice.qr.wasRead && !invoice.llm) {
    if (options.dryRun || !keyReader || llmUsage.calls >= options.maxLlmCalls) {
      llmUsage.pending++;

      return false;
    }

    llmUsage.calls++;

    const reading = await keyReader.readKeyAndTotal(
      await prepareImage(imagePath(invoice.image)),
    );

    setLlmReading(invoice, {
      ...reading,
      rereadKey: reading.accessKey,
      frequency: null,
      source: "openai",
    });

    invoices.save(invoice);
  } else if (!invoice.qr.wasRead && invoice.llm)
    setLlmReading(invoice, invoice.llm);

  if (!invoice.accessKey) {
    invoice.status = "no_key";
    invoices.save(invoice);

    return false;
  }

  invoice.model = invoice.accessKey.slice(20, 22);

  // 4. local validation
  const validation = validateKey(invoice.accessKey, KEY_RULE);

  if (!validation.ok) {
    invoice.status = "rejected";
    invoice.rejectionReason = validation.reason;
    invoices.save(invoice);

    return false;
  }

  // 5. dedup
  if (queriedKeys.has(invoice.accessKey))
    return skip(deps, invoice, "key_already_queried");

  // routing happens early so invoices without a service do not take a batch slot
  const invoiceRoute = route(invoice.accessKey);

  if (invoiceRoute.type === "skip")
    return skip(deps, invoice, invoiceRoute.reason);

  invoice.service = invoiceRoute.service;
  invoice.status = "validated";
  invoices.save(invoice);

  return true;
};
