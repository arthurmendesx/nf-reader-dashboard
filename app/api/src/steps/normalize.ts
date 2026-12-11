import type { Item, NormalizedInvoice } from "../types.js";
import type { InfosimplesResponse } from "../providers/infosimples/index.js";

type Obj = Record<string, unknown>;

// "1.234,56" (BR format) or number: returns number | null
export const parseNumber = (value: unknown): number | null => {
  if (typeof value === "string") {
    const text = value.includes(",")
      ? value.replace(/\./g, "").replace(",", ".")
      : value;

    const parsed = text.trim() === "" ? Number.NaN : Number(text);

    return Number.isFinite(parsed) ? parsed : null;
  }

  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const firstNumber = (...values: (number | null)[]) =>
  values.find((value) => value !== null) ?? null;

const toText = (value: unknown) =>
  value == null || value === "" ? null : String(value);

const onlyDigits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

const asObject = (value: unknown): Obj =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};

const asObjects = (value: unknown): Obj[] =>
  Array.isArray(value) ? (value as Obj[]) : [];

// "28/11/2025 - 14:03:49" or "2025-11-28T..." -> "2025-11-28"
const toIsoDate = (value: unknown) => {
  const iso = String(value ?? "").match(/(\d{4})-(\d{2})-(\d{2})/);

  if (iso) return iso[0];

  const brazilian = String(value ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})/);

  return brazilian ? `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}` : "";
};

// The Infosimples field names (produtos, emitente, valor_total...) are read as they come.
// Formats:
//  - standard: sefaz/nfce, state "nfce"/"nfce-resumida" services and CF-e (SP, CE)
//  - full: sp/nfce, ce/nfce and "nfce-completa" (nfe, produtos, totais; has NCM and EAN)
//  - mg: mg/nfce-resumida (produtos_servicos, valores)
export const normalizeInvoice = (data: Obj): NormalizedInvoice => {
  if ("produtos_servicos" in data && "valores" in data)
    return normalizeMg(data);

  if ("nfe" in data && "totais" in data) return normalizeFull(data);

  return normalizeStandard(data);
};

// A 200 with no products: SEFAZ answered before the receipt was published in full, or with an
// empty document. It is billed, but it is not an invoice: never saved for replay (a later
// retry must query again) and never redeemed.
export const isEmptyAnswer = ({
  code,
  data,
}: Pick<InfosimplesResponse, "code" | "data">) => {
  const first = data?.[0];

  return (
    code === 200 && (!first || !normalizeInvoice(first as Obj).items.length)
  );
};

const normalizeStandard = (data: Obj): NormalizedInvoice => {
  const issuer = asObject(data.emitente);
  const info = asObject(data.informacoes_nota);

  const items: Item[] = asObjects(data.produtos).map((product, i) => ({
    lineNumber: i + 1,

    code: toText(product.codigo),
    description: toText(product.nome ?? product.descricao),

    quantity: parseNumber(product.normalizado_quantidade ?? product.quantidade),
    unit: toText(product.unidade),
    unitPrice: parseNumber(
      product.normalizado_valor_unitario ?? product.valor_unitario,
    ),
    totalPrice: parseNumber(
      product.normalizado_valor_total_produto ??
        product.normalizado_valor_total_item ??
        product.valor_total_produto ??
        product.valor_total_item,
    ),

    ean: toText(product.ean ?? product.gtin ?? product.codigo_barras),
    ncm: toText(product.ncm),
  }));

  return {
    accessKey: "",

    issuerCnpj: issuer.cnpj ? onlyDigits(issuer.cnpj).padStart(14, "0") : "",
    issuerName: toText(issuer.nome_razao_social) ?? "",
    issueDate: toIsoDate(info.data_emissao ?? data.data_hora_emissao),

    // RR returns the total in valor_pago
    total: firstNumber(
      parseNumber(data.normalizado_valor_total),
      parseNumber(data.valor_total),
      parseNumber(data.normalizado_valor_a_pagar),
      parseNumber(data.valor_a_pagar),
      parseNumber(data.valor_pago),
    ),
    isCanceled: typeof data.cancelada === "boolean" ? data.cancelada : null,

    responseKey: onlyDigits(info.chave_acesso ?? data.chave_acesso),

    items,
  };
};

const normalizeFull = (data: Obj): NormalizedInvoice => {
  const issuer = asObject(data.emitente);
  const nfe = asObject(data.nfe);
  const totals = asObject(data.totais);

  const items: Item[] = asObjects(data.produtos).map((product, i) => ({
    lineNumber: i + 1,

    code: toText(product.codigo),
    description: toText(product.descricao),

    quantity: parseNumber(product.quantidade_comercial ?? product.qtd),
    unit: toText(product.unidade_comercial ?? product.unidade),
    unitPrice: parseNumber(product.valor_unitario_comercial),
    totalPrice: parseNumber(product.normalizado_valor ?? product.valor),

    ean: toText(product.ean_comercial),
    ncm: toText(product.ncm),
  }));

  const situation = toText(nfe.situacao)?.toLowerCase();

  return {
    accessKey: "",

    issuerCnpj: onlyDigits(issuer.normalizado_cnpj ?? issuer.cnpj).padStart(
      14,
      "0",
    ),
    issuerName: toText(issuer.nome) ?? "",
    issueDate: toIsoDate(
      nfe.data_emissao ?? asObject(nfe.emissao).data_emissao ?? nfe.emissao,
    ),

    total: firstNumber(
      parseNumber(nfe.normalizado_valor_total),
      parseNumber(totals.normalizado_valor_nfe),
      parseNumber(nfe.valor_total),
      parseNumber(totals.valor_nfe),
    ),
    isCanceled: situation ? situation.includes("cancel") : null,

    responseKey: onlyDigits(
      data.normalizado_chave_acesso ?? data.chave_acesso ?? nfe.chave_acesso,
    ),

    items,
  };
};

const normalizeMg = (data: Obj): NormalizedInvoice => {
  const issuer = asObject(data.emitente);
  const nfce = asObject(data.nfce);
  const values = asObject(data.valores);

  const items: Item[] = asObjects(data.produtos_servicos).map((product, i) => ({
    lineNumber: i + 1,

    code: null, // the MG summary has no item code, NCM or EAN
    description: toText(product.descricao),

    quantity: parseNumber(product.quantidade),
    unit: toText(product.unidade_comercial),
    unitPrice: parseNumber(
      product.normalizado_valor_unitario ?? product.valor_unitario,
    ),
    totalPrice: parseNumber(product.normalizado_valor ?? product.valor),

    ean: null,
    ncm: null,
  }));

  const situation = toText(data.situacao_atual)?.toLowerCase();

  return {
    accessKey: "",

    issuerCnpj: onlyDigits(issuer.normalizado_cnpj ?? issuer.cnpj).padStart(
      14,
      "0",
    ),
    issuerName: toText(issuer.razao_social) ?? "",
    issueDate: toIsoDate(nfce.data_emissao),

    total: firstNumber(
      parseNumber(values.normalizado_valor_total_servico),
      parseNumber(values.valor_total_servico),
    ),
    isCanceled: situation ? situation.includes("cancel") : null,

    responseKey: onlyDigits(data.chave_acesso),

    items,
  };
};

export type Checks = {
  isCnpjMatching: boolean;
  isResponseKeyMatching: boolean | null;

  isLlmTotalMatching: boolean | null;
  isLlmRereadKeyEqual: boolean | null;

  itemsSum: number | null;
  isItemsSumMatchingTotal: boolean | null;
};

export const buildChecks = (
  invoice: NormalizedInvoice,
  accessKey: string,
  llmTotal: number | null,
  llmRereadKey: string | null | undefined,
): Checks => {
  const itemsSum = invoice.items.length
    ? Math.round(
        invoice.items.reduce((sum, item) => sum + (item.totalPrice ?? 0), 0) *
          100,
      ) / 100
    : null;

  return {
    isCnpjMatching: invoice.issuerCnpj === accessKey.slice(6, 20),
    isResponseKeyMatching: invoice.responseKey
      ? invoice.responseKey === accessKey
      : null,

    isLlmTotalMatching:
      llmTotal != null && invoice.total != null
        ? Math.abs(llmTotal - invoice.total) <= 0.01
        : null,
    isLlmRereadKeyEqual:
      llmRereadKey === undefined ? null : llmRereadKey === accessKey,

    itemsSum,
    isItemsSumMatchingTotal:
      itemsSum != null && invoice.total != null
        ? Math.abs(itemsSum - invoice.total) <= 0.05
        : null,
  };
};

export type GroupedItem<Code extends string | null = string | null> = {
  code: Code;
  description: string | null;
  unit: string | null;

  lineCount: number;
  quantity: number;
  totalPrice: number;
};

// Repeated items (same code; without code, same description) sum quantity and value.
// Generic over the code so items whose code was already filled keep `code: string`.
export const groupItems = <I extends Item>(
  items: I[],
): GroupedItem<I["code"]>[] => {
  const groupMap = new Map<string, GroupedItem<I["code"]>>();

  for (const item of items) {
    const key = item.code ?? `desc:${item.description}`;

    const group = groupMap.get(key) ?? {
      code: item.code,
      description: item.description,
      unit: item.unit,

      lineCount: 0,
      quantity: 0,
      totalPrice: 0,
    };

    group.lineCount++;

    group.quantity =
      Math.round((group.quantity + (item.quantity ?? 0)) * 1e4) / 1e4;

    group.totalPrice =
      Math.round((group.totalPrice + (item.totalPrice ?? 0)) * 100) / 100;

    groupMap.set(key, group);
  }

  return [...groupMap.values()];
};
