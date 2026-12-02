export type EmbeddingResult = {
  vectors: number[][]; // vectors[i] belongs to texts[i]
  inputTokens: number;
};

export interface IAIEmbeddingProvider {
  embed(texts: string[]): Promise<EmbeddingResult>;
}
