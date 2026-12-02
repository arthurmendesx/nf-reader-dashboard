import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import ExcelJS from "exceljs";

import { groupItems } from "../steps/normalize.js";

import { paths } from "../config.js";
import type { Invoice } from "../types.js";
import { toCsvRow } from "../util.js";

const INVOICE_COLUMNS = [
  "image",
  "batch",

  "key_source",
  "access_key",
  "model",

  "status",
  "rejection_reason",
  "skip_reason",
  "cnpj_alert",
  "would_skip_by_eligibility",

  "service",
  "infosimples_code",
  "infosimples_message",
  "is_billable",
  "infosimples_price",
  "infosimples_elapsed_ms",
  "infosimples_attempts",

  "issuer_cnpj",
  "is_cnpj_matching",
  "is_response_key_matching",
  "issuer_name",

  "brasilapi_name",
  "cnae_code",
  "cnae_description",
  "registration_status",
  "is_state_matching",
  "brasilapi_status",
  "brasilapi_elapsed_ms",

  "issue_date",
  "api_total",
  "llm_total",
  "is_llm_total_matching",
  "is_llm_reread_key_equal",

  "item_count",
  "items_sum",
  "is_items_sum_matching_total",

  "is_canceled",
  "has_cpf",

  "llm_input_tokens",
  "llm_output_tokens",
  "llm_cost_usd",
] as const;

const ITEM_COLUMNS = [
  "access_key",

  "line_number",
  "code",
  "description",

  "quantity",
  "unit",
  "unit_price",
  "total_price",

  "ean",
  "ncm",
] as const;

const GROUPED_ITEM_COLUMNS = [
  "access_key",

  "code",
  "description",
  "unit",

  "line_count",
  "quantity",
  "total_price",
] as const;

const TEXT_COLUMNS = /^(access_key|issuer_cnpj|code|ean|ncm)$/;

const toInvoiceRow = (
  invoice: Invoice,
): Record<(typeof INVOICE_COLUMNS)[number], unknown> => ({
  image: invoice.image,
  batch: invoice.batch ?? "",

  key_source: invoice.keySource ?? "",
  access_key: invoice.accessKey ?? "",
  model: invoice.model,

  status: invoice.status,
  rejection_reason: invoice.rejectionReason,
  skip_reason: invoice.skipReason,
  cnpj_alert: invoice.cnpjAlert,
  would_skip_by_eligibility: invoice.wouldSkipByEligibility,

  service: invoice.service,
  infosimples_code: invoice.infosimples?.code ?? "",
  infosimples_message: invoice.infosimples?.codeMessage ?? "",
  is_billable: invoice.infosimples?.billable ?? "",
  infosimples_price: invoice.infosimples?.price ?? "",
  infosimples_elapsed_ms: invoice.infosimples?.elapsedMs ?? "",
  infosimples_attempts: invoice.infosimples?.attempts ?? "",

  issuer_cnpj: invoice.normalized?.issuerCnpj ?? "",
  is_cnpj_matching: invoice.checks?.isCnpjMatching ?? "",
  is_response_key_matching: invoice.checks?.isResponseKeyMatching ?? "",
  issuer_name: invoice.normalized?.issuerName ?? "",

  brasilapi_name: invoice.brasilApi?.razao_social ?? "",
  cnae_code: invoice.brasilApi?.cnae_fiscal ?? "",
  cnae_description: invoice.brasilApi?.cnae_fiscal_descricao ?? "",
  registration_status: invoice.brasilApi?.descricao_situacao_cadastral ?? "",
  is_state_matching: invoice.isStateMatching ?? "",
  brasilapi_status: invoice.brasilApi?.status ?? "",
  brasilapi_elapsed_ms: invoice.brasilApi?.ms ?? "",

  issue_date: invoice.normalized?.issueDate ?? "",
  api_total: invoice.normalized?.total ?? "",
  llm_total: invoice.llm?.total ?? "",
  is_llm_total_matching: invoice.checks?.isLlmTotalMatching ?? "",
  is_llm_reread_key_equal: invoice.checks?.isLlmRereadKeyEqual ?? "",

  item_count: invoice.normalized?.items.length ?? "",
  items_sum: invoice.checks?.itemsSum ?? "",
  is_items_sum_matching_total: invoice.checks?.isItemsSumMatchingTotal ?? "",

  is_canceled: invoice.normalized?.isCanceled ?? "",
  has_cpf: invoice.hasCpf ?? "",

  llm_input_tokens: invoice.llm?.inputTokens ?? "",
  llm_output_tokens: invoice.llm?.outputTokens ?? "",
  llm_cost_usd: invoice.llm?.costUsd ?? "",
});

export const exportInvoices = async (invoices: Invoice[], dir = paths.out) => {
  await mkdir(dir, { recursive: true });

  const invoiceRows = invoices.map(toInvoiceRow);

  const itemRows = invoices.flatMap((invoice) =>
    (invoice.normalized?.items ?? []).map((item) => ({
      access_key: invoice.accessKey,

      line_number: item.lineNumber,
      code: item.code,
      description: item.description,

      quantity: item.quantity,
      unit: item.unit,
      unit_price: item.unitPrice,
      total_price: item.totalPrice,

      ean: item.ean,
      ncm: item.ncm,
    })),
  );

  const groupedItemRows = invoices.flatMap((invoice) =>
    groupItems(invoice.normalized?.items ?? []).map((group) => ({
      access_key: invoice.accessKey,

      code: group.code,
      description: group.description,
      unit: group.unit,

      line_count: group.lineCount,
      quantity: group.quantity,
      total_price: group.totalPrice,
    })),
  );

  const toCsv = (columns: readonly string[], rows: Record<string, unknown>[]) =>
    `${[toCsvRow([...columns]), ...rows.map((row) => toCsvRow(columns.map((column) => row[column])))].join("\n")}\n`;

  await writeFile(
    join(dir, "invoices.csv"),
    toCsv(INVOICE_COLUMNS, invoiceRows),
  );

  await writeFile(join(dir, "items.csv"), toCsv(ITEM_COLUMNS, itemRows));

  await writeFile(
    join(dir, "grouped_items.csv"),
    toCsv(GROUPED_ITEM_COLUMNS, groupedItemRows),
  );

  // xlsx: key and CNPJ columns as text (otherwise Excel rounds the 44 digits)
  const workbook = new ExcelJS.Workbook();

  const addSheet = (
    name: string,
    columns: readonly string[],
    rows: Record<string, unknown>[],
  ) => {
    const sheet = workbook.addWorksheet(name);

    sheet.columns = columns.map((column) => ({
      header: column,
      key: column,
      width:
        column === "access_key"
          ? 48
          : Math.min(40, Math.max(12, column.length + 2)),
      style: TEXT_COLUMNS.test(column) ? { numFmt: "@" } : {},
    }));

    for (const row of rows) {
      sheet.addRow(
        Object.fromEntries(
          columns.map((column) => [
            column,
            TEXT_COLUMNS.test(column) &&
            row[column] != null &&
            row[column] !== ""
              ? String(row[column])
              : row[column],
          ]),
        ),
      );
    }

    sheet.getRow(1).font = { bold: true };
  };

  addSheet("invoices", INVOICE_COLUMNS, invoiceRows);
  addSheet("items", ITEM_COLUMNS, itemRows);
  addSheet("grouped_items", GROUPED_ITEM_COLUMNS, groupedItemRows);
  await workbook.xlsx.writeFile(join(dir, "invoices.xlsx"));

  return {
    invoices: invoiceRows.length,
    items: itemRows.length,
    groupedItems: groupedItemRows.length,
  };
};
