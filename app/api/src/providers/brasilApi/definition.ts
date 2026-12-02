import type { BrasilApi } from "../../types.js";
import type { FetchFn } from "../../util.js";

export type BrasilApiOptions = {
  fetchFn?: FetchFn;
  intervalMs?: number;
  retryWaitMs?: number;
  file?: string;
};

export type BrasilApiLookup = { info: BrasilApi; fromCache: boolean };

export interface IBrasilApiProvider {
  // cache only, never the network (used by --dry-run)
  getCached(cnpj: string): Promise<BrasilApi | null>;

  // never blocks the invoice: network failure or persistent 429 become a status and the flow goes on
  lookup(cnpj: string): Promise<BrasilApiLookup>;
}
