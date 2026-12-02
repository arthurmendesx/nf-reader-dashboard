// 1 = same direction, 0 = unrelated.
export const cosineSimilarity = (a: number[], b: number[]) => {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] ** 2;
    normB += b[i] ** 2;
  }

  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
};
