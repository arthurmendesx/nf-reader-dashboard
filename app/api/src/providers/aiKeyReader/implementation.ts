import OpenAI from "openai";

import { LLM_QR_READER_MODEL, LLM_QR_READER_PRICE } from "../../config.js";

import type { IAIKeyReaderProvider, KeyReading } from "./definition.js";
import { JSON_SCHEMA, PROMPT, outputSchema } from "./utils.js";

export class AIKeyReaderProvider implements IAIKeyReaderProvider {
  // Created on first use: the injector builds every provider up front, even without a key.
  private client?: OpenAI;

  private getClient() {
    if (!process.env.OPENAI_API_KEY)
      throw new Error("OPENAI_API_KEY is not set (.env)");

    this.client ??= new OpenAI({ timeout: 180_000, maxRetries: 2 });

    return this.client;
  }

  async readKeyAndTotal(jpeg: Buffer): Promise<KeyReading> {
    const startedAt = Date.now();

    const response = await this.getClient().chat.completions.create({
      model: LLM_QR_READER_MODEL,
      max_completion_tokens: 6000,

      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
                detail: "high",
              },
            },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "key_and_total",
          strict: true,
          schema: JSON_SCHEMA,
        },
      },
    });

    const output = outputSchema.parse(
      JSON.parse(response.choices[0].message.content ?? "{}"),
    );

    const inputTokens = response.usage?.prompt_tokens ?? 0;
    const outputTokens = response.usage?.completion_tokens ?? 0;

    return {
      accessKey: output.access_key?.replace(/[\s.\-]/g, "") || null,
      total: output.total,
      confidence: output.confidence,

      inputTokens,
      outputTokens,
      costUsd:
        (inputTokens * LLM_QR_READER_PRICE.input +
          outputTokens * LLM_QR_READER_PRICE.output) /
        1e6,

      latencyMs: Date.now() - startedAt,
    };
  }
}
