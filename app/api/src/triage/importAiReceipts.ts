import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ensureCompany } from "../entities/Companies/index.js";
import { toRedeemedItems } from "../entities/Invoices/index.js";
import { inject } from "../injectors/index.js";
import type { ReceiptReading } from "../providers/aiReceiptReader/index.js";
import { classifyInvoice } from "../rag/index.js";
import type { NormalizedInvoice } from "../types.js";

type TriageRow = {
  image: string;
  group: string;
  printedKey?: string | null;
  infosimples?: string | null;
};

type AiFile = { reading: ReceiptReading; confidence: { score: number } | null };

const MOCK_PANELISTS = [1001, 1002, 1003, 1004, 1005];

// The key is authoritative for the issuer: it was validated, the transcribed CNPJ was not.
const toNormalizedInvoice = (
  accessKey: string,
  reading: ReceiptReading,
): NormalizedInvoice => ({
  accessKey,

  issuerCnpj: accessKey.slice(6, 20),
  issuerName: reading.issuer_name ?? "",
  issueDate: reading.issue_date ?? "",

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

// Receipts with a valid printed key that SEFAZ (Infosimples) could not answer: redeemed from
// the AI transcription, marked with `aiReading`, then classified like any other invoice.
// Safe to rerun: a key already redeemed is skipped.
export const importAiReceipts = async (triageDir: string) => {
  const deps = inject.provide(
    "InvoicesRepository",
    "PanelistsRepository",
    "ProductsRepository",
    "CompaniesRepository",
    "BrasilApiProvider",
    "AIEmbeddingProvider",
    "VectorStoreProvider",
    "AIProductClassifierProvider",
  );

  const rows: TriageRow[] = JSON.parse(
    await readFile(join(triageDir, "triage.json"), "utf8"),
  );

  const candidates = rows.filter(
    ({ group, printedKey, infosimples }) =>
      group === "nf_no_qr" && printedKey && infosimples !== "done",
  );

  const result = { imported: [] as string[], skipped: [] as string[] };

  for (const [index, { image, printedKey }] of candidates.entries()) {
    const accessKey = printedKey!;

    if (await deps.InvoicesRepository.getInvoice(accessKey)) {
      result.skipped.push(accessKey);
      continue;
    }

    const { reading, confidence }: AiFile = JSON.parse(
      await readFile(join(triageDir, "ai", `${image}.json`), "utf8"),
    );

    const invoice = toNormalizedInvoice(accessKey, reading);
    const panelistId = MOCK_PANELISTS[index % MOCK_PANELISTS.length];

    await ensureCompany({
      cnpj: invoice.issuerCnpj,
      companies: deps.CompaniesRepository,
      brasilApi: deps.BrasilApiProvider,
    });

    await deps.InvoicesRepository.redeem({
      panelistId,
      accessKey,
      aiReading: { image, confidence: confidence?.score ?? null, invoice },
      items: toRedeemedItems(invoice),
    });

    await classifyInvoice(
      { panelistId, accessKey },
      {
        panelists: deps.PanelistsRepository,
        products: deps.ProductsRepository,
        embedding: deps.AIEmbeddingProvider,
        vectorStore: deps.VectorStoreProvider,
        classifier: deps.AIProductClassifierProvider,
      },
    );

    result.imported.push(accessKey);
  }

  return { imported: result.imported.length, skipped: result.skipped };
};
