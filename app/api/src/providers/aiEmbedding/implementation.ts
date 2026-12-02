import OpenAI from "openai";

import { EMBEDDING_MODEL } from "../../config.js";

import type { EmbeddingResult, IAIEmbeddingProvider } from "./definition.js";

const MAX_INPUTS = 2048;

export class AIEmbeddingProvider implements IAIEmbeddingProvider {
  private client?: OpenAI;

  private getClient() {
    if (!process.env.OPENAI_API_KEY)
      throw new Error("OPENAI_API_KEY is not set (.env)");

    this.client ??= new OpenAI({ timeout: 120_000, maxRetries: 2 });

    return this.client;
  }

  async embed(texts: string[]): Promise<EmbeddingResult> {
    if (texts.some((text) => !text.trim()))
      throw new Error("the embedding API rejects empty texts");

    const result: EmbeddingResult = { vectors: [], inputTokens: 0 };

    for (let start = 0; start < texts.length; start += MAX_INPUTS) {
      const response = await this.getClient().embeddings.create({
        model: EMBEDDING_MODEL,
        input: texts.slice(start, start + MAX_INPUTS),
      });

      result.vectors.push(
        ...response.data
          .sort((a, b) => a.index - b.index)
          .map(({ embedding }) => embedding),
      );

      result.inputTokens += response.usage.prompt_tokens;
    }

    return result;
  }
}
