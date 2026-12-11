import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ensureCompany } from "../entities/Companies/index.js";
import { toRedeemedItems } from "../entities/Invoices/index.js";
import { inject } from "../injectors/index.js";
import type { ReceiptReading } from "../providers/aiReceiptReader/index.js";
import { classifyInvoice } from "../rag/index.js";
import { toCalendarDate } from "../steps/receiptConfidence.js";
import { validateKey } from "../steps/validateKey.js";
import type { NormalizedInvoice } from "../types.js";

type TriageRow = {
  image: string;
  group: string;
  printedKey?: string | null;
  infosimples?: string | null;
};

type AiFile = { reading: ReceiptReading; confidence: { score: number } | null };

type ImportDeps = Pick<
  ReturnType<typeof provideDeps>,
  | "InvoicesRepository"
  | "PanelistsRepository"
  | "CompaniesRepository"
  | "BrasilApiProvider"
> & {
  classify: (invoice: {
    panelistId: number;
    accessKey: string;
  }) => Promise<unknown>;
};

const MOCK_PANELISTS = [1001, 1002, 1003, 1004, 1005];

const KEY_MODELS = ["55", "59", "65"];

const provideDeps = () =>
  inject.provide(
    "InvoicesRepository",
    "PanelistsRepository",
    "ProductsRepository",
    "CompaniesRepository",
    "BrasilApiProvider",
    "AIEmbeddingProvider",
    "VectorStoreProvider",
    "AIProductClassifierProvider",
  );

export const resolveAccessKey = (
  printedKey: string,
  reading: ReceiptReading,
) => {
  const printed = validateKey(printedKey, { models: KEY_MODELS });

  if (!printed.ok) return { error: `printed_key_${printed.reason}` } as const;

  const transcribed = reading.access_key?.replace(/\D/g, "") ?? null;

  if (
    transcribed &&
    validateKey(transcribed, { models: KEY_MODELS }).ok &&
    transcribed !== printedKey
  )
    return { error: "key_mismatch" } as const;

  return { accessKey: printedKey };
};

// The key is authoritative for the issuer: it was validated, the transcribed CNPJ was not.
const toNormalizedInvoice = (
  accessKey: string,
  reading: ReceiptReading,
): NormalizedInvoice => ({
  accessKey,

  issuerCnpj: accessKey.slice(6, 20),
  issuerName: reading.issuer_name ?? "",
  issueDate: toCalendarDate(reading.issue_date) ?? "",

  total: reading.total_paid,
  isCanceled: null,
  responseKey: "",

  items: reading.items.map((item, index) => ({
    lineNumber: index + 1,

    code: null,
    description: item.description,

    quantity: item.quantity,
    unit: item.unit,
    unitPrice: item.unit_price,
    totalPrice: item.total_price,

    ean: null,
    ncm: null,
  })),
});

export const importAiReceipt = async (
  {
    image,
    accessKey,
    panelistId,
    file,
  }: {
    image: string;
    accessKey: string;
    panelistId: number;
    file: AiFile;
  },
  deps: ImportDeps,
) => {
  // A reading with no items is a photo that hides them: importing it adds an empty receipt.
  if (!file.reading.items.length) return "noItems";

  const redeemed = await deps.InvoicesRepository.getInvoice(accessKey);
  let owner = panelistId;

  if (redeemed) {
    const items = await deps.PanelistsRepository.listInvoiceItems({
      panelistId: redeemed.panelistId,
      accessKey,
    });

    // Redeemed with no items (an empty SEFAZ answer): the reading fills it, same owner.
    if (items.length) {
      if (items.every(({ category }) => category)) return "skipped";

      await deps.classify({ panelistId: redeemed.panelistId, accessKey });

      return "classified";
    }

    await deps.InvoicesRepository.deleteInvoice(accessKey);
    owner = redeemed.panelistId;
  }

  const invoice = toNormalizedInvoice(accessKey, file.reading);

  await ensureCompany({
    cnpj: invoice.issuerCnpj,
    companies: deps.CompaniesRepository,
    brasilApi: deps.BrasilApiProvider,
  });

  await deps.InvoicesRepository.redeem({
    panelistId: owner,
    accessKey,
    aiReading: { image, confidence: file.confidence?.score ?? null, invoice },
    items: toRedeemedItems(invoice),
  });

  await deps.classify({ panelistId: owner, accessKey });

  return redeemed ? "refilled" : "imported";
};

// Receipts with a valid printed key that SEFAZ (Infosimples) could not answer: redeemed from
// the AI transcription, marked with `aiReading`, then classified like any other invoice.
export const importAiReceipts = async (triageDir: string) => {
  const deps = provideDeps();

  const classify = (invoice: { panelistId: number; accessKey: string }) =>
    classifyInvoice(invoice, {
      panelists: deps.PanelistsRepository,
      products: deps.ProductsRepository,
      embedding: deps.AIEmbeddingProvider,
      vectorStore: deps.VectorStoreProvider,
      classifier: deps.AIProductClassifierProvider,
    });

  const rows: TriageRow[] = JSON.parse(
    await readFile(join(triageDir, "triage.json"), "utf8"),
  );

  const candidates = rows.filter(
    ({ group, printedKey, infosimples }) =>
      group === "nf_no_qr" && printedKey && infosimples !== "done",
  );

  const result = {
    imported: [] as string[],
    refilled: [] as string[],
    classified: [] as string[],
    skipped: [] as string[],
    noItems: [] as string[],
    conflicts: [] as { image: string; printedKey: string; error: string }[],
  };

  for (const [index, { image, printedKey }] of candidates.entries()) {
    const file: AiFile = JSON.parse(
      await readFile(join(triageDir, "ai", `${image}.json`), "utf8"),
    );

    const key = resolveAccessKey(printedKey!, file.reading);

    if (key.error) {
      result.conflicts.push({
        image,
        printedKey: printedKey!,
        error: key.error,
      });
      continue;
    }

    const status = await importAiReceipt(
      {
        image,
        accessKey: key.accessKey,
        panelistId: MOCK_PANELISTS[index % MOCK_PANELISTS.length],
        file,
      },
      { ...deps, classify },
    );

    result[status].push(key.accessKey);
  }

  return {
    imported: result.imported.length,
    refilled: result.refilled,
    classified: result.classified,
    skipped: result.skipped,
    noItems: result.noItems,
    conflicts: result.conflicts,
  };
};
