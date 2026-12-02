export type VectorMatch = { id: string; score: number };

export type VectorStoreOptions = { file?: string };

// Local file today; S3 Vectors (or another store) would be a second implementation.
export interface IVectorStoreProvider {
  upsert(id: string, vector: number[]): Promise<void>;

  // Highest cosine similarity first.
  findNearest(vector: number[], topK: number): Promise<VectorMatch[]>;

  clear(): Promise<void>;
}
