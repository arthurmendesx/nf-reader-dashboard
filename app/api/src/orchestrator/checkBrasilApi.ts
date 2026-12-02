import { STATE_ABBREVIATION_MAP } from "../steps/routing.js";

import { EXCLUDED_CNAES } from "../config.js";
import type { BrasilApi, Invoice } from "../types.js";

import type { BatchOptions, BatchResult, Deps } from "./types.js";

// only 200 and 404 are final answers; network errors, 429, 403 etc. are queried again
export const isBrasilApiFinal = (info: BrasilApi | null) =>
  info?.status === 200 || info?.status === 404;

export const isSupermarketCnae = (cnae: unknown) =>
  /^471[12]/.test(String(cnae ?? ""));

// Fetches the company (cache only in a plain dry-run) and stores it on the invoice. Returns false when still unknown.
export const loadBrasilApi = async (
  invoice: Invoice,
  options: BatchOptions,
  { brasilApi }: Deps,
) => {
  if (isBrasilApiFinal(invoice.brasilApi)) return true;

  const cnpj = (invoice.accessKey ?? "").slice(6, 20);

  const info =
    options.dryRun && !options.withBrasilApi
      ? await brasilApi.getCached(cnpj)
      : (await brasilApi.lookup(cnpj)).info;

  if (info) invoice.brasilApi = info;

  return Boolean(info);
};

// Step 6 (BrasilAPI) and 7 (simulated eligibility): moves the invoice to 'ready' or 'skipped'.
export const checkBrasilApi = async (
  invoice: Invoice,
  options: BatchOptions,
  deps: Deps,
  result: BatchResult,
) => {
  const accessKey = invoice.accessKey ?? "";

  if (!(await loadBrasilApi(invoice, options, deps))) {
    result.pendingBrasilApiImages.push(invoice.image);

    return;
  }

  const info = invoice.brasilApi;

  if (!info) return;

  if (info.status === 404) {
    invoice.status = "skipped";
    invoice.skipReason = "cnpj_not_found";
    deps.invoices.save(invoice);

    return;
  }

  if (info.status === 200) {
    const registration = info.descricao_situacao_cadastral ?? "";

    invoice.cnpjAlert =
      registration && registration !== "ATIVA" ? `status_${registration}` : ""; // never blocks

    invoice.isStateMatching =
      STATE_ABBREVIATION_MAP[accessKey.slice(0, 2)] === info.uf;

    invoice.wouldSkipByEligibility = EXCLUDED_CNAES.some((prefix) =>
      String(info.cnae_fiscal ?? "").startsWith(prefix),
    );
  }

  invoice.status = "ready";
  deps.invoices.save(invoice);
};
