import { z } from "zod";

// Round 2 prompt (rodada2_lib.py) + the total, translated to English. Field names are the
// model's JSON contract.
export const PROMPT = `This is a photo of a Brazilian purchase receipt (NFC-e / electronic tax receipt).
Your only task: transcribe the 44-digit ACCESS KEY ("chave de acesso") printed on the receipt (near the QR code, usually next to "Consulte pela chave de acesso").

Rules:
- Return only the 44 digits, with no spaces or dots.
- If ANY digit is illegible, cut off or doubtful, return access_key = null. Never guess, complete or invent a digit.
- If no access key is visible in the image, return null.
- Do not read the QR code; transcribe the printed number.
- confidence: "high" if every digit is sharp, "medium" if there was some doubt, "low" if the reading is uncertain.
- Do not include any other receipt data (no CPF or personal data).
- Also return total: the receipt total ("valor total", a number with a decimal point), or null if illegible.`;

export const outputSchema = z.object({
  access_key: z.string().nullable(),
  total: z.number().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
});

export const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["access_key", "total", "confidence"],

  properties: {
    access_key: { type: ["string", "null"] },
    total: { type: ["number", "null"] },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
  },
} as const;
