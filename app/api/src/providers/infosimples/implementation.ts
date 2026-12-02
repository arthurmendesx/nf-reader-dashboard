import { INFOSIMPLES_TIMEOUT_MS } from "../../config.js";
import { sleep } from "../../util.js";

import {
  type IInfosimplesProvider,
  type InfosimplesOptions,
  type InfosimplesQueryResult,
  type InfosimplesResponse,
  responseSchema,
} from "./definition.js";
import { RETRYABLE_CODES } from "./utils.js";

export class InfosimplesProvider implements IInfosimplesProvider {
  private token;

  private fetchFn;

  private wait;

  constructor({
    token = process.env.INFOSIMPLES_TOKEN,
    fetchFn = fetch,
    wait = sleep,
  }: InfosimplesOptions = {}) {
    this.token = token;
    this.fetchFn = fetchFn;
    this.wait = wait;
  }

  async query(
    service: string,
    paramName: string,
    value: string,
  ): Promise<InfosimplesQueryResult> {
    if (!this.token) throw new Error("INFOSIMPLES_TOKEN is not set (.env)");

    let attempts = 0;

    for (;;) {
      attempts++;

      const httpResponse = await this.fetchFn(
        `https://api.infosimples.com/api/v2/consultas/${service}`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            token: this.token,
            [paramName]: value,
            timeout: "300",
          }),
          signal: AbortSignal.timeout(INFOSIMPLES_TIMEOUT_MS),
        },
      );

      let body: unknown;

      try {
        body = await httpResponse.json();
      } catch {
        body = {
          code: -1,
          code_message: `non-JSON response http=${httpResponse.status}`,
        };
      }

      const parsed = responseSchema.safeParse(body);

      const response: InfosimplesResponse = parsed.success
        ? parsed.data
        : { code: -1, code_message: "response outside the expected format" };

      if (RETRYABLE_CODES.has(response.code) && attempts <= 2) {
        await this.wait(10_000 * attempts);

        continue;
      }

      return { response, attempts };
    }
  }
}
