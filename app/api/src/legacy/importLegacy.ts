import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { type Deps, registerImages } from "../orchestrator/index.js";

import { buildChecks, normalizeInvoice } from "../steps/normalize.js";
import { validateKey } from "../steps/validateKey.js";

import type { Invoice } from "../types.js";
import { brasilApiSchema } from "../types.js";

import { paths } from "../config.js";
import { parseCsv } from "../util.js";

const groundTruthSchema = z.record(
  z.string(),

  z
    .object({
      qr_lido: z.boolean(),
      chave: z.string().nullable(),
      metodo: z.string().nullable(),
    })
    .loose(),
);
const legacyEntrySchema = z.object({
  chave: z.string(),

  servico: z.string(),

  code: z.number(),

  billable: z.boolean(),

  price: z.union([z.string(), z.number()]).nullable(),

  imagem: z.string(),

  ts: z.string(),
});

const toBoolean = (text: string) =>
  text === "True" ? true : text === "False" ? false : null;

const toNumber = (text: string) => (text === "" ? null : Number(text));

const mapLegacyRow = (row: Record<string, string>) => ({
  image: row.imagem,
  batch: Number(row.bloco),

  keySource: row.origem_chave,
  accessKey: row.chave,

  model: row.modelo,
  service: row.servico,
  rejectionReason: row.motivo_reprovacao,
  skipReason: row.motivo_pulo,

  cnpjAlert: row.alerta_cnpj,

  wouldSkipByEligibility: toBoolean(row.seria_pulada_elegibilidade) ?? false,

  isStateMatching: toBoolean(row.uf_confere),
  hasCpf: toBoolean(row.cpf_presente),

  llmTotal: toNumber(row.total_llm),
  isLlmRereadKeyEqual: row.chave_llm_nova_igual === "True",

  code: row.code,
  codeMessage: row.code_message,

  isBillable: row.cobrada === "True",
  price: toNumber(row.preco),
  elapsedMs: toNumber(row.tempo_infosimples_ms),
  attempts: Number(row.tentativas || 1),
});

const solConsensus = (keys: string[]) => {
  if (!keys.length) return { accessKey: null, frequency: "0/3" };

  const countMap = new Map<string, number>();

  for (const key of keys) countMap.set(key, (countMap.get(key) ?? 0) + 1);

  const max = Math.max(...countMap.values());

  let top = [...countMap]
    .filter(([, count]) => count === max)
    .map(([key]) => key);

  if (top.length > 1) {
    const valid = top.filter((key) => validateKey(key).ok);
    top = valid.length ? valid : top;
  }

  return top.length > 1
    ? { accessKey: null, frequency: "sem_consenso" }
    : { accessKey: top[0], frequency: `${max}/3` };
};

const importQrReadings = async (invoiceByImageMap: Map<string, Invoice>) => {
  const groundTruth = groundTruthSchema.parse(
    JSON.parse(await readFile(join(paths.legacy, "gabarito.json"), "utf8")),
  );

  let count = 0;

  for (const [image, reading] of Object.entries(groundTruth)) {
    const invoice = invoiceByImageMap.get(image);

    if (!invoice || invoice.qr) continue;
    invoice.qr = {
      wasRead: reading.qr_lido,
      method: reading.metodo ? `legacy:${reading.metodo}` : null,
    };

    if (reading.qr_lido && reading.chave) {
      invoice.accessKey = reading.chave;
      invoice.keySource = "qr";
    }
    count++;
  }
  return count;
};

const importSolReadings = async (invoiceByImageMap: Map<string, Invoice>) => {
  const rows = parseCsv(
    await readFile(join(paths.legacy, "resultados_rodada2.csv"), "utf8"),
  ).filter((row) => row.modelo === "gpt-6.2-sol");

  const keysByImageMap = new Map<string, string[]>();

  for (const row of rows) {
    if (row.chave_resposta)
      keysByImageMap.set(row.imagem, [
        ...(keysByImageMap.get(row.imagem) ?? []),
        row.chave_resposta.replace(/[\s.\-]/g, ""),
      ]);
  }

  let count = 0;

  for (const invoice of invoiceByImageMap.values()) {
    if (
      invoice.qr?.wasRead ||
      invoice.llm ||
      !rows.some((row) => row.imagem === invoice.image)
    )
      continue;

    const { accessKey, frequency } = solConsensus(
      keysByImageMap.get(invoice.image) ?? [],
    );

    invoice.llm = {
      accessKey,
      frequency,
      rereadKey: null,

      total: null,
      confidence: null,

      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      latencyMs: null,

      source: "round2",
    };
    count++;
  }

  return count;
};

const importBrasilApiCache = async () => {
  const legacyCache = z
    .record(z.string(), z.looseObject({ status: z.number() }))
    .parse(
      JSON.parse(
        await readFile(
          join(paths.legacy, "rodada3/brasilapi_cache.json"),
          "utf8",
        ),
      ),
    );

  const currentCache: Record<string, unknown> = existsSync(paths.brasilApiCache)
    ? JSON.parse(await readFile(paths.brasilApiCache, "utf8"))
    : {};

  let count = 0;

  for (const [cnpj, entry] of Object.entries(legacyCache)) {
    if (cnpj in currentCache) continue;
    currentCache[cnpj] = entry;
    count++;
  }

  await mkdir(paths.cache, { recursive: true });
  await writeFile(paths.brasilApiCache, JSON.stringify(currentCache, null, 1));

  return { cache: legacyCache, count };
};

const importQueriedKeys = async ({ queriedKeys }: Deps) => {
  const lines = (
    await readFile(join(paths.legacy, "rodada3/estado.jsonl"), "utf8")
  )
    .split("\n")
    .filter((line) => line.trim());

  let count = 0;

  for (const line of lines) {
    const entry = legacyEntrySchema.parse(JSON.parse(line));

    if (!queriedKeys.has(entry.chave)) count++;

    queriedKeys.register({
      accessKey: entry.chave,
      service: entry.servico,

      code: entry.code,
      billable: entry.billable,
      price: entry.price == null ? null : Number(entry.price),

      image: entry.imagem,
      timestamp: entry.ts,
    });
  }

  return count;
};

const importRawFiles = async () => {
  await mkdir(paths.raw, { recursive: true });

  const files = await readdir(join(paths.legacy, "rodada3/raw"));

  for (const file of files)
    await copyFile(
      join(paths.legacy, "rodada3/raw", file),
      join(paths.raw, file),
    );

  return files.length;
};

const applyLegacyRow = async (
  invoice: Invoice,
  row: ReturnType<typeof mapLegacyRow>,
  cnpjCache: Record<string, unknown>,
) => {
  invoice.accessKey = row.accessKey;
  invoice.keySource = row.keySource === "qr" ? "qr" : "llm";
  invoice.model = row.model;
  invoice.service = row.service;
  invoice.batch = row.batch;

  invoice.rejectionReason = row.rejectionReason;
  invoice.skipReason = row.skipReason;

  invoice.cnpjAlert = row.cnpjAlert;
  invoice.wouldSkipByEligibility = row.wouldSkipByEligibility;
  invoice.isStateMatching = row.isStateMatching;

  invoice.hasCpf = row.hasCpf;

  const cached = cnpjCache[row.accessKey.slice(6, 20)];

  if (cached) invoice.brasilApi = brasilApiSchema.parse(cached);

  if (row.keySource !== "qr" && invoice.llm) {
    invoice.llm.total = row.llmTotal;
    invoice.llm.rereadKey = row.isLlmRereadKeyEqual ? row.accessKey : null;
  }

  if (!row.code) {
    if (row.skipReason) invoice.status = "skipped";
    else if (row.rejectionReason) invoice.status = "rejected";

    return false;
  }

  invoice.infosimples = {
    code: Number(row.code),
    codeMessage: row.codeMessage,

    billable: row.isBillable,
    price: row.price,

    elapsedMs: row.elapsedMs,
    attempts: row.attempts,
  };

  invoice.status = "queried";

  const rawFile = join(paths.raw, `${row.accessKey}.json`);

  if (invoice.infosimples.code !== 200 || !existsSync(rawFile)) return false;

  const data = (
    JSON.parse(await readFile(rawFile, "utf8")) as {
      data?: Record<string, unknown>[];
    }
  ).data?.[0];

  if (!data) return false;

  const normalized = normalizeInvoice(data);

  normalized.accessKey = row.accessKey;
  invoice.normalized = normalized;

  invoice.checks = buildChecks(
    normalized,
    row.accessKey,
    invoice.llm?.total ?? null,
    invoice.keySource === "llm" ? invoice.llm?.rereadKey : undefined,
  );

  invoice.status = "normalized";

  return true;
};

export const importLegacy = async (deps: Deps) => {
  const report = {
    images: await registerImages(deps),

    qr: 0,
    sol: 0,

    cache: 0,
    queriedKeys: 0,

    invoices: 0,
    normalized: 0,
    raw: 0,
  };

  const invoiceByImageMap = new Map<string, Invoice>(
    deps.invoices.all().map((invoice) => [invoice.image, invoice]),
  );

  report.qr = await importQrReadings(invoiceByImageMap);
  report.sol = await importSolReadings(invoiceByImageMap);

  const { cache, count: cacheCount } = await importBrasilApiCache();

  report.cache = cacheCount;
  report.queriedKeys = await importQueriedKeys(deps);
  report.raw = await importRawFiles();

  for (const row of parseCsv(
    await readFile(join(paths.legacy, "rodada3/notas.csv"), "utf8"),
  ).map(mapLegacyRow)) {
    const invoice = invoiceByImageMap.get(row.image);

    if (!invoice) continue;
    if (await applyLegacyRow(invoice, row, cache)) report.normalized++;

    report.invoices++;
  }

  deps.invoices.saveMany([...invoiceByImageMap.values()]);

  return report;
};
