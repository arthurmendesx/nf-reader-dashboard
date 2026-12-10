import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { z } from "zod";

import { BRASILAPI_INTERVAL_MS, paths } from "../../config.js";
import { type BrasilApi, brasilApiSchema } from "../../types.js";
import { sleep } from "../../util.js";

import type {
  BrasilApiLookup,
  BrasilApiOptions,
  IBrasilApiProvider,
} from "./definition.js";

const cacheSchema = z.record(z.string(), brasilApiSchema.loose());

const isFinal = ({ status, municipio }: BrasilApi) =>
  (status === 200 && !!municipio) || status === 404;

export class BrasilApiProvider implements IBrasilApiProvider {
  private cache: Record<string, BrasilApi> | null = null;

  private lastCallAt = 0;

  private queue: Promise<unknown> = Promise.resolve();

  private fetchFn;

  private intervalMs;

  private retryWaitMs;

  private file;

  constructor({
    fetchFn = fetch,
    intervalMs = BRASILAPI_INTERVAL_MS,
    retryWaitMs = 5000,
    file = paths.brasilApiCache,
  }: BrasilApiOptions = {}) {
    this.fetchFn = fetchFn;
    this.intervalMs = intervalMs;
    this.retryWaitMs = retryWaitMs;
    this.file = file;
  }

  private async loadCache() {
    if (this.cache) return this.cache;

    try {
      this.cache = cacheSchema.parse(
        JSON.parse(await readFile(this.file, "utf8")),
      );
    } catch {
      this.cache = {};
    }

    return this.cache;
  }

  private async saveCache(entries: Record<string, BrasilApi>) {
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify(entries, null, 1));
    await rename(`${this.file}.tmp`, this.file);
  }

  private async fetchRemote(cnpj: string): Promise<BrasilApi> {
    let last: BrasilApi = { status: "network_error" };

    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = this.lastCallAt + this.intervalMs - Date.now();

      if (wait > 0) await sleep(wait);

      const startedAt = Date.now();

      try {
        // BrasilAPI's edge answers 403/429 to Node's default user agent.
        const response = await this.fetchFn(
          `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
          {
            signal: AbortSignal.timeout(30_000),
            headers: { "user-agent": "nf-pipeline/1.0" },
          },
        );

        this.lastCallAt = Date.now();

        const ms = this.lastCallAt - startedAt;

        if (response.status === 429 && attempt < 2) {
          last = { status: 429, ms };
          await sleep(this.retryWaitMs * (attempt + 1));

          continue;
        }

        if (response.status === 200)
          return brasilApiSchema.parse({
            ...(await response.json()),
            status: 200,
            ms,
          });

        return { status: response.status, ms };
      } catch {
        this.lastCallAt = Date.now();

        return { status: "network_error" };
      }
    }

    return last;
  }

  async getCached(cnpj: string) {
    return (await this.loadCache())[cnpj] ?? null;
  }

  lookup(cnpj: string): Promise<BrasilApiLookup> {
    const run = this.queue.then(async () => {
      const entries = await this.loadCache();

      const cached = entries[cnpj];

      if (cached && isFinal(cached)) return { info: cached, fromCache: true };

      const info = await this.fetchRemote(cnpj);

      if (isFinal(info)) {
        entries[cnpj] = info;
        await this.saveCache(entries);
      }

      return { info, fromCache: false };
    });

    this.queue = run.catch(() => undefined);

    return run;
  }
}
