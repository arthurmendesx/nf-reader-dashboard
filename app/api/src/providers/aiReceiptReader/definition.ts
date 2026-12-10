import type { ReceiptOutput } from "./utils.js";

export type ReceiptReading = ReceiptOutput & {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
};

export interface IAIReceiptReaderProvider {
  // Plan C, for a photo with no readable QR: document type and, for a receipt, its content.
  readReceipt(jpeg: Buffer): Promise<ReceiptReading>;
}
