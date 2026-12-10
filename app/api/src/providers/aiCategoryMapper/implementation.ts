import OpenAI from "openai";

import { LLM_CLASSIFIER_MODEL } from "../../config.js";

import type {
  IAICategoryMapperProvider,
  ProposeParams,
  ProposeResult,
} from "./definition.js";

import { SYSTEM_PROMPT, buildUserPrompt, jsonSchema, outputSchema } from "./utils.js";

export class AICategoryMapperProvider implements IAICategoryMapperProvider {
  // Created on first use: the injector builds every provider up front, even without a key.
  private client?: OpenAI;

  private getClient() {
    if (!process.env.OPENAI_API_KEY)
      throw new Error("OPENAI_API_KEY is not set (.env)");

    this.client ??= new OpenAI({ timeout: 300_000, maxRetries: 2 });

    return this.client;
  }

  async propose(params: ProposeParams): Promise<ProposeResult> {
    const response = await this.getClient().chat.completions.create({
      model: LLM_CLASSIFIER_MODEL,
      max_completion_tokens: 32_000,

      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(params) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "category_map", strict: true, schema: jsonSchema },
      },
    });

    const { mappings } = outputSchema.parse(
      JSON.parse(response.choices[0].message.content ?? "{}"),
    );

    return {
      mappings,
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    };
  }
}
