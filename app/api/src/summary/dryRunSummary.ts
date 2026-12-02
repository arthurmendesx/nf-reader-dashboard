import type { BatchResult } from "../orchestrator/index.js";

import {
  NFCE_SERVICE_MAP,
  UNIFIED_NFCE_SERVICE,
  servicePrice,
} from "../steps/nfceServices.js";
import { route } from "../steps/routing.js";

import { AVERAGE_INFOSIMPLES_PRICE } from "../config.js";
import type { Invoice } from "../types.js";
import { countBy } from "../util.js";

import { truncate } from "./format.js";

const CFE_SURCHARGE = 0.04;

const UNIFIED_ESTIMATED_PRICE = 0.26;

const surchargeOf = (service: string) =>
  Object.values(NFCE_SERVICE_MAP).find((entry) => entry.service === service)
    ?.surcharge ?? CFE_SURCHARGE;

const estimatedPrice = (service: string) =>
  service === UNIFIED_NFCE_SERVICE
    ? UNIFIED_ESTIMATED_PRICE
    : servicePrice(surchargeOf(service));

const destination = (invoice: Invoice) => {
  if (invoice.skipReason)
    return `NAO vai para a Infosimples: ${invoice.skipReason}`;

  if (!invoice.brasilApi)
    return "BrasilAPI pendente (sem cache) -> iria para a Infosimples";

  const llmNote =
    invoice.keySource === "llm" && invoice.llm?.total == null
      ? " | chamara o sol para ler o total"
      : "";

  const invoiceRoute = invoice.accessKey ? route(invoice.accessKey) : null;

  const fallbackNote =
    invoiceRoute?.type === "query" && invoiceRoute.fallback
      ? ` (fallback ${invoiceRoute.fallback} se 609/617/618) ~${estimatedPrice(invoice.service).toFixed(2)}`
      : "";

  return `VAI para a Infosimples: ${invoice.service}${fallbackNote}${invoice.cnpjAlert ? ` | alerta: ${invoice.cnpjAlert}` : ""}${llmNote}`;
};

export const dryRunSummary = (result: BatchResult) => {
  const lines = [
    "=== DRY-RUN: nenhuma chamada a OpenAI nem a Infosimples ===",
    "",
  ];

  result.invoices.forEach((invoice, i) => {
    const company = invoice.brasilApi;

    lines.push(
      `${i + 1}. [${invoice.keySource === "qr" ? "qr " : "llm"}] ${invoice.image}`,
    );

    lines.push(
      `   chave=${invoice.accessKey} modelo=${invoice.model}${invoice.llm?.frequency ? ` (sol: ${invoice.llm.frequency})` : ""} | CNPJ da chave=${invoice.accessKey?.slice(6, 20)}`,
    );

    lines.push(
      company?.status === 200
        ? `   BrasilAPI 200: ${company.razao_social} | CNAE ${company.cnae_fiscal} ${truncate(company.cnae_fiscal_descricao ?? "", 60)} | ${company.descricao_situacao_cadastral} | ${company.municipio}/${company.uf} | uf_confere=${invoice.isStateMatching}`
        : `   BrasilAPI ${company ? company.status : "pendente"}`,
    );

    lines.push(`   -> ${destination(invoice)}`);
  });

  const queried = result.invoices.filter((invoice) => !invoice.skipReason);

  const estimated = queried.reduce(
    (total, invoice) =>
      total +
      (invoice.brasilApi || invoice.service
        ? estimatedPrice(invoice.service)
        : AVERAGE_INFOSIMPLES_PRICE),
    0,
  );

  lines.push(
    "",
    `Resumo: ${queried.length} consulta(s) Infosimples (~${estimated.toFixed(2)}), ${result.invoices.length - queried.length} pulada(s) pelo caminho`,
  );

  if (result.pendingLlmCount)
    lines.push(
      `${result.pendingLlmCount} nota(s) sem QR e sem chave da rodada 2 ficaram pendentes de LLM (nao lidas no dry-run)`,
    );

  if (result.pendingBrasilApiImages.length)
    lines.push(
      `${result.pendingBrasilApiImages.length} CNPJ(s) sem cache da BrasilAPI (use --with-brasilapi para consultar, gratuito mas ~4 s cada)`,
    );

  if (result.discarded.length)
    lines.push(
      `Descartadas no caminho: ${JSON.stringify(countBy(result.discarded, (invoice) => invoice.rejectionReason || invoice.skipReason || invoice.status))}`,
    );

  return lines.join("\n");
};
