import OpenAI from "openai";

import { NO_CATEGORY } from "../../analytics/categoryCatalog.js";
import { LLM_CLASSIFIER_MODEL } from "../../config.js";

import type {
  ClassifyParams,
  ClassifyResult,
  IAIProductClassifierProvider,
} from "./definition.js";

import {
  buildJsonSchema,
  buildSystemPrompt,
  buildUserPrompt,
  outputSchema,
} from "./utils.js";

export class AIProductClassifierProvider implements IAIProductClassifierProvider {
  // Created on first use: the injector builds every provider up front, even without a key.
  private client?: OpenAI;

  private getClient() {
    if (!process.env.OPENAI_API_KEY)
      throw new Error("OPENAI_API_KEY is not set (.env)");

    this.client ??= new OpenAI({ timeout: 120_000, maxRetries: 2 });

    return this.client;
  }

  async classify(params: ClassifyParams): Promise<ClassifyResult> {
    const response = await this.getClient().chat.completions.create({
      model: LLM_CLASSIFIER_MODEL,
      max_completion_tokens: 4000,

      messages: [
        { role: "system", content: buildSystemPrompt(params.isClosed) },
        { role: "user", content: buildUserPrompt(params) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "product_classification",
          strict: true,
          schema: buildJsonSchema(params),
        },
      },
    });

    const { brand, categoryId, subcategory, confidence } = outputSchema.parse(
      JSON.parse(response.choices[0].message.content ?? "{}"),
    );

    return {
      classification: {
        brand: brand?.trim().toLowerCase() || null,
        categoryId: categoryId === NO_CATEGORY ? null : categoryId,
        subcategory: subcategory.trim(),
        confidence,
      },

      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    };
  }
}
