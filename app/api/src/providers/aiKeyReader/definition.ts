export type KeyReading = {
  accessKey: string | null;
  total: number | null;
  confidence: string;

  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
};

export interface IAIKeyReaderProvider {
  // Plan B: reads the printed access key and the total from a receipt photo.
  readKeyAndTotal(jpeg: Buffer): Promise<KeyReading>;
}
