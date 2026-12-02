import type { BatchResult } from "../orchestrator/index.js";

import { AVERAGE_INFOSIMPLES_PRICE, EXCLUDED_CNAES } from "../config.js";
import type { Invoice } from "../types.js";
import { countBy } from "../util.js";

import { average, truncate } from "./format.js";
import { keyStats } from "./keyStats.js";
import {
  SERVICE_KINDS,
  serviceStats,
  serviceStatsLine,
} from "./serviceStats.js";

const sumPrices = (invoices: Invoice[]) =>
  invoices.reduce(
    (total, invoice) => total + (invoice.infosimples?.price ?? 0),
    0,
  );

const serviceSection = (
  title: string,
  invoices: Invoice[],
  isDetailed: boolean,
) => {
  const { byServiceMap, byKindMap } = serviceStats(invoices);
  const lines = [title];

  for (const kind of SERVICE_KINDS) {
    const stats = byKindMap.get(kind);

    if (stats) lines.push(serviceStatsLine(kind, stats));
  }

  if (isDetailed)
    for (const [service, stats] of byServiceMap)
      lines.push(serviceStatsLine(`  ${service}`, stats));

  return lines;
};

const llmSection = (invoices: Invoice[]) => {
  const llmInvoices = invoices.filter((invoice) => invoice.keySource === "llm");

  if (!llmInvoices.length) return [];

  const found = llmInvoices.filter(
    (invoice) => invoice.infosimples?.code === 200,
  );

  const withTotal = found.filter(
    (invoice) => invoice.checks?.isLlmTotalMatching != null,
  );

  const lines = [
    `- **Notas sem QR (chave do sol):** ${llmInvoices.length} | existiam na SEFAZ (200): ${found.length}/${llmInvoices.length} | CNPJ da resposta conferiu: ${found.filter((invoice) => invoice.checks?.isCnpjMatching).length}/${found.length} | total da LLM bateu: ${withTotal.filter((invoice) => invoice.checks?.isLlmTotalMatching).length}/${withTotal.length}`,
  ];

  for (const invoice of llmInvoices.filter((item) => !item.infosimples)) {
    lines.push(
      `  - NAO consultada: ${truncate(invoice.image, 40)} (${invoice.skipReason || invoice.status}); chave lida pelo sol: ${invoice.accessKey}`,
    );
  }

  const divergent = found.filter(
    (invoice) =>
      invoice.checks &&
      (invoice.checks.isLlmTotalMatching === false ||
        !invoice.checks.isCnpjMatching ||
        invoice.checks.isResponseKeyMatching === false),
  );

  lines.push(
    `- **Divergencias entre a SEFAZ e a foto (destaque):** ${divergent.length ? "" : "nenhuma"}`,
  );

  for (const invoice of divergent) {
    lines.push(
      `  - ${truncate(invoice.image, 45)}: total LLM ${invoice.llm?.total} x API ${invoice.normalized?.total} | CNPJ confere: ${invoice.checks?.isCnpjMatching} | chave da resposta confere: ${invoice.checks?.isResponseKeyMatching}`,
    );
  }

  return lines;
};

const storeTypeSection = (invoices: Invoice[]) => {
  const lines = ["", "### Tipo de loja e itens de exemplo"];

  for (const invoice of invoices) {
    const company =
      invoice.brasilApi?.status === 200 ? invoice.brasilApi : null;

    lines.push(
      `- ${truncate(invoice.image, 40)} | ${company ? `${company.razao_social} | CNAE ${company.cnae_fiscal} ${truncate(company.cnae_fiscal_descricao ?? "", 60)}` : "sem BrasilAPI"}`,
    );

    const items = invoice.normalized?.items ?? [];

    if (!items.length)
      lines.push(
        `    (sem itens: ${invoice.infosimples ? `resposta ${invoice.infosimples.code}` : invoice.skipReason || invoice.status})`,
      );

    for (const item of items.slice(0, 3)) {
      lines.push(
        `    ${item.quantity ?? "?"} ${item.unit ?? ""} | ${item.description ?? "(sem descricao)"} | ${item.totalPrice ?? "?"} | cod ${item.code ?? "-"} ncm ${item.ncm ?? "-"}`,
      );
    }
  }

  return lines;
};

const descriptionSection = (invoices: Invoice[]) => {
  const targets = invoices.filter(
    (invoice) =>
      /RENNER|ZAMP/i.test(
        invoice.brasilApi?.razao_social ?? invoice.normalized?.issuerName ?? "",
      ) && invoice.normalized,
  );

  if (!targets.length) return [];

  const lines = ["", "### Renner e Burger King (Zamp): as descricoes servem?"];

  for (const invoice of targets) {
    const items = invoice.normalized?.items ?? [];

    lines.push(
      `- ${invoice.normalized?.issuerName} | ${items.length} item(ns)`,
    );

    for (const item of items.slice(0, 8))
      lines.push(
        `    ${item.description ?? "(sem descricao)"} | cod ${item.code ?? "-"} | ncm ${item.ncm ?? "-"} | ean ${item.ean ?? "-"}`,
      );
  }

  return lines;
};

const allKeysSection = (allInvoices: Invoice[]) => {
  const stats = keyStats(allInvoices);

  return [
    "",
    "### Conjunto todo: chaves",
    `- ${stats.total} imagens registradas (${stats.duplicates} duplicadas pelo hash)`,
    `- QR lido: ${stats.qrRead} | sem QR: ${stats.withoutQr}`,
    `- Dos sem QR: sol devolveu chave ${stats.llmWithKey}, **sol devolveu null / sem consenso ${stats.llmWithoutKey}**, ainda nao lidos pelo sol ${stats.notReadByLlm}`,
    `- **Sem chave no total (nem QR nem sol): ${stats.llmWithoutKey} de ${stats.total} (${((100 * stats.llmWithoutKey) / stats.total).toFixed(1)}%)**`,
  ];
};

export const batchSummary = (result: BatchResult, allInvoices: Invoice[]) => {
  const batch = result.invoices;
  const queried = batch.filter((invoice) => invoice.infosimples);
  const billed = queried.filter((invoice) => invoice.infosimples?.billable);

  const cumulativeSpend = sumPrices(
    allInvoices.filter((invoice) => invoice.infosimples?.billable),
  );

  const averagePrice =
    average(
      allInvoices
        .filter(
          (invoice) =>
            invoice.infosimples?.billable && invoice.infosimples.price,
        )
        .map((invoice) => invoice.infosimples?.price ?? 0),
    ) || AVERAGE_INFOSIMPLES_PRICE;

  const cnpjSkips = batch.filter(
    (invoice) => invoice.skipReason === "cnpj_not_found",
  );

  const simulatedSkips = batch.filter(
    (invoice) => invoice.wouldSkipByEligibility,
  );

  const alerts = batch.filter((invoice) => invoice.cnpjAlert);

  const stateMismatches = batch.filter(
    (invoice) => invoice.isStateMatching === false,
  );

  const cnaeCounts = countBy(
    batch.filter((invoice) => invoice.brasilApi?.cnae_fiscal),
    (invoice) =>
      `${invoice.brasilApi?.cnae_fiscal} ${truncate(invoice.brasilApi?.cnae_fiscal_descricao ?? "", 60)}`,
  );

  const elapsed = queried
    .map((invoice) => invoice.infosimples?.elapsedMs ?? 0)
    .filter(Boolean);

  const sumMismatches = batch.filter(
    (invoice) => invoice.checks?.isItemsSumMatchingTotal === false,
  );

  const errors = queried.filter(
    (invoice) => invoice.infosimples && invoice.infosimples.code !== 200,
  );

  const notQueried = batch.filter(
    (invoice) => invoice.status === "ready" && !invoice.infosimples,
  );

  const withoutCharge = batch.filter(
    (invoice) => invoice.status === "ready" && invoice.infosimples,
  );

  const lines = [`## Resumo do lote ${result.batchId}`, ""];

  lines.push(
    `- Notas: ${batch.length} | por origem: ${JSON.stringify(countBy(batch, (invoice) => invoice.keySource ?? "-"))}`,
  );

  lines.push(
    `- Decisao: consultadas ${queried.length} | puladas: ${JSON.stringify(
      countBy(
        batch.filter((invoice) => invoice.skipReason),
        (invoice) => invoice.skipReason,
      ),
    )} | descartadas antes do lote: ${JSON.stringify(countBy(result.discarded, (invoice) => invoice.rejectionReason || invoice.skipReason || invoice.status))}`,
  );

  lines.push(
    `- Servicos: ${JSON.stringify(countBy(queried, (invoice) => invoice.service))} | codigos: ${JSON.stringify(countBy(queried, (invoice) => String(invoice.infosimples?.code)))}`,
  );

  lines.push(
    `- Cobradas: ${billed.length} | custo do lote: ${sumPrices(billed).toFixed(2)} | acumulado: ${cumulativeSpend.toFixed(2)} (header.price)`,
  );

  lines.push(
    `- Economia por consultas puladas (CNPJ inexistente): ${cnpjSkips.length} x ${averagePrice.toFixed(2)} = ${(cnpjSkips.length * averagePrice).toFixed(2)}`,
  );

  lines.push(
    `- Elegibilidade simulada: ${simulatedSkips.length} nota(s) seriam puladas (EXCLUDED_CNAES=${EXCLUDED_CNAES.length ? EXCLUDED_CNAES.join(",") : "vazia"}); economia potencial ${(simulatedSkips.length * averagePrice).toFixed(2)}`,
  );

  lines.push(
    ...serviceSection(
      "- **Taxa de sucesso e custo por servico (este lote):**",
      batch,
      true,
    ),
  );

  lines.push(
    ...serviceSection("- Acumulado (todos os lotes):", allInvoices, false),
  );

  if (alerts.length)
    lines.push(
      `- Alertas de CNPJ: ${alerts.map((invoice) => `${truncate(invoice.image, 25)} ${invoice.cnpjAlert}`).join("; ")}`,
    );

  lines.push(...llmSection(batch));

  lines.push(
    `- UF da chave x UF da BrasilAPI: ${batch.filter((invoice) => invoice.isStateMatching === true).length} conferem, ${stateMismatches.length} divergem`,
  );

  lines.push(
    `- CNAE principal: ${
      Object.entries(cnaeCounts)
        .map(([cnae, count]) => `${cnae} x${count}`)
        .join("; ") || "-"
    }`,
  );

  lines.push(
    elapsed.length
      ? `- Tempo Infosimples: media ${average(elapsed).toFixed(0)} ms, max ${Math.max(...elapsed)} ms`
      : "- Tempo Infosimples: n/a",
  );

  lines.push(
    `- Soma dos itens != total da API: ${sumMismatches.length}/${queried.filter((invoice) => invoice.normalized).length}${sumMismatches.map((invoice) => `\n  - ${truncate(invoice.image, 40)}: soma ${invoice.checks?.itemsSum} x total ${invoice.normalized?.total}`).join("")}`,
  );

  for (const invoice of errors)
    lines.push(
      `- Resposta ${invoice.infosimples?.code} em ${truncate(invoice.image, 30)}: ${truncate(invoice.infosimples?.codeMessage ?? "", 80)}`,
    );

  if (result.stopReason)
    lines.push(`- **Lote interrompido:** ${result.stopReason}`);

  if (notQueried.length)
    lines.push(
      `- ${notQueried.length} nota(s) ficaram prontas, sem consulta (retomam no proximo lote)`,
    );

  if (withoutCharge.length)
    lines.push(
      `- ${withoutCharge.length} nota(s) sem dados e sem cobranca (${withoutCharge.map((invoice) => invoice.infosimples?.code).join(", ")}); podem ser tentadas de novo no proximo lote`,
    );

  lines.push(
    ...storeTypeSection(batch),
    ...descriptionSection(batch),
    ...allKeysSection(allInvoices),
  );

  lines.push("", "Lote concluido. Parando: aguardando seu OK para o proximo.");

  return lines.join("\n");
};
