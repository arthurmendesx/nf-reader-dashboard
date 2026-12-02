import { z } from "zod";

export const itemSchema = z.object({
  lineNumber: z.number(),

  code: z.string().nullable(),
  description: z.string().nullable(),

  quantity: z.number().nullable(),
  unit: z.string().nullable(),
  unitPrice: z.number().nullable(),
  totalPrice: z.number().nullable(),

  ean: z.string().nullable(),
  ncm: z.string().nullable(),
});

export type Item = z.infer<typeof itemSchema>;

export const normalizedInvoiceSchema = z.object({
  accessKey: z.string(),

  issuerCnpj: z.string(),
  issuerName: z.string(),
  issueDate: z.string(),

  total: z.number().nullable(),
  isCanceled: z.boolean().nullable(),
  responseKey: z.string(),

  items: z.array(itemSchema),
});

export type NormalizedInvoice = z.infer<typeof normalizedInvoiceSchema>;

// Field names follow the BrasilAPI response.
export const brasilApiSchema = z.object({
  status: z.union([z.number(), z.literal("network_error")]),
  ms: z.number().optional(),

  razao_social: z.string().nullish(),
  nome_fantasia: z.string().nullish(),

  cnae_fiscal: z.number().nullish(),
  cnae_fiscal_descricao: z.string().nullish(),

  uf: z.string().nullish(),
  municipio: z.string().nullish(),

  descricao_situacao_cadastral: z.string().nullish(),
});

export type BrasilApi = z.infer<typeof brasilApiSchema>;

export const STATUSES = [
  "registered", // ingestion only
  "duplicate", // same hash as another photo
  "no_key", // neither QR nor LLM returned a key
  "rejected", // key failed local validation
  "validated", // valid key, waiting for BrasilAPI
  "ready", // passed BrasilAPI and eligibility, ready for Infosimples
  "skipped", // skipReason is set
  "queried", // Infosimples answered (any code)
  "normalized", // queried with 200 and normalized
] as const;

export type Status = (typeof STATUSES)[number];

export const FINAL_STATUSES: Status[] = [
  "duplicate",
  "no_key",
  "rejected",
  "skipped",
  "queried",
  "normalized",
];

export const invoiceSchema = z.object({
  image: z.string(),
  hash: z.string(),
  status: z.enum(STATUSES),
  batch: z.number().nullable().default(null),

  qr: z
    .object({ wasRead: z.boolean(), method: z.string().nullable() })
    .nullable()
    .default(null),

  llm: z
    .object({
      accessKey: z.string().nullable(),
      frequency: z.string().nullable().default(null),
      rereadKey: z.string().nullable().default(null),

      total: z.number().nullable().default(null),
      confidence: z.string().nullable().default(null),

      inputTokens: z.number().nullable().default(null),
      outputTokens: z.number().nullable().default(null),
      costUsd: z.number().nullable().default(null),
      latencyMs: z.number().nullable().default(null),

      source: z.enum(["round2", "openai"]),
    })
    .nullable()
    .default(null),

  keySource: z.enum(["qr", "llm"]).nullable().default(null),
  accessKey: z.string().nullable().default(null),
  model: z.string().default(""),

  rejectionReason: z.string().default(""),
  skipReason: z.string().default(""),

  cnpjAlert: z.string().default(""),
  wouldSkipByEligibility: z.boolean().default(false),
  isStateMatching: z.boolean().nullable().default(null),
  brasilApi: brasilApiSchema.nullable().default(null),

  service: z.string().default(""),

  infosimples: z
    .object({
      code: z.number(),
      codeMessage: z.string(),

      billable: z.boolean(),
      price: z.number().nullable(),

      elapsedMs: z.number().nullable(),
      attempts: z.number(),
    })
    .nullable()
    .default(null),

  // every call made for the invoice, in order (state service and, if any, the unified fallback)
  calls: z
    .array(
      z.object({
        service: z.string(),
        code: z.number(),
        billable: z.boolean(),
        price: z.number().nullable(),
      }),
    )
    .default([]),

  hasCpf: z.boolean().nullable().default(null),

  normalized: normalizedInvoiceSchema.nullable().default(null),

  checks: z
    .object({
      isCnpjMatching: z.boolean(),
      isResponseKeyMatching: z.boolean().nullable(),

      isLlmTotalMatching: z.boolean().nullable(),
      isLlmRereadKeyEqual: z.boolean().nullable(),

      itemsSum: z.number().nullable(),
      isItemsSumMatchingTotal: z.boolean().nullable(),
    })
    .nullable()
    .default(null),
});

export type Invoice = z.infer<typeof invoiceSchema>;

export const newInvoice = (image: string, hash: string): Invoice =>
  invoiceSchema.parse({ image, hash, status: "registered" });
