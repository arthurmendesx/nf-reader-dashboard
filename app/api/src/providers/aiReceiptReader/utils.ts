import { z } from "zod";

// Plan C, for a photo with no readable QR: say what the document is and, when it is a purchase
// receipt, transcribe it. Field names are the model's JSON contract.
export const PROMPT = `You receive one photo sent by a survey panelist as proof of purchase in Brazil.

1. Classify the document (document_type):
- "nfce": NFC-e / DANFE NFC-e (consumer electronic receipt, model 65)
- "cfe_sat": CF-e SAT or "cupom fiscal" (model 59, São Paulo/Ceará)
- "nfe_danfe": DANFE of an NF-e, model 55 (usually A4)
- "nfse": service invoice (NFS-e)
- "sample": a template, example or mock receipt, not a real purchase
- "other_document": text document that is not a tax receipt (order, quote, "sem valor fiscal", report, voucher, certificate, screen of an app)
- "no_document": photo of a person, object, place, card, or too blurry to read

2. Only if document_type is nfce, cfe_sat or nfe_danfe, transcribe what is legible:
- issuer_name, issuer_cnpj (14 digits, no punctuation), issue_date (YYYY-MM-DD)
- access_key: the 44 printed digits, or null if any digit is doubtful. Never guess a digit.
- items: every product line in order, with description exactly as printed, quantity, unit, unit_price and total_price (numbers with a decimal point)
- discount (receipt-level, positive number or null) and total_paid ("valor a pagar" / "valor total")
- Use null for anything illegible or cut off. Never invent a value to make the sums match.
- Never transcribe the consumer's CPF, name or any personal data.

3. confidence: "high" if every transcribed field is sharp, "medium" if some were doubtful, "low" if most of the reading is uncertain. notes: one short sentence about what was hard to read, or null.`;

const nullableText = z.string().nullable();
const nullableNumber = z.number().nullable();

export const DOCUMENT_TYPES = [
  "nfce",
  "cfe_sat",
  "nfe_danfe",
  "nfse",
  "sample",
  "other_document",
  "no_document",
] as const;

export const RECEIPT_TYPES: readonly string[] = [
  "nfce",
  "cfe_sat",
  "nfe_danfe",
];

export const outputSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPES),

  issuer_name: nullableText,
  issuer_cnpj: nullableText,
  issue_date: nullableText,
  access_key: nullableText,

  items: z.array(
    z.object({
      description: nullableText,
      quantity: nullableNumber,
      unit: nullableText,
      unit_price: nullableNumber,
      total_price: nullableNumber,
    }),
  ),
  discount: nullableNumber,
  total_paid: nullableNumber,

  confidence: z.enum(["high", "medium", "low"]),
  notes: nullableText,
});

export type ReceiptOutput = z.infer<typeof outputSchema>;

const text = { type: ["string", "null"] };
const number = { type: ["number", "null"] };

export const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "document_type",
    "issuer_name",
    "issuer_cnpj",
    "issue_date",
    "access_key",
    "items",
    "discount",
    "total_paid",
    "confidence",
    "notes",
  ],

  properties: {
    document_type: { type: "string", enum: DOCUMENT_TYPES },

    issuer_name: text,
    issuer_cnpj: text,
    issue_date: text,
    access_key: text,

    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "description",
          "quantity",
          "unit",
          "unit_price",
          "total_price",
        ],
        properties: {
          description: text,
          quantity: number,
          unit: text,
          unit_price: number,
          total_price: number,
        },
      },
    },
    discount: number,
    total_paid: number,

    confidence: { type: "string", enum: ["high", "medium", "low"] },
    notes: text,
  },
} as const;
