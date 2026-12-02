import type { IAIKeyReaderProvider } from "../providers/aiKeyReader/index.js";
import type { IBrasilApiProvider } from "../providers/brasilApi/index.js";
import type { IInfosimplesProvider } from "../providers/infosimples/index.js";

import type { InvoiceStore } from "../store/invoices.js";
import type { QueriedKeys } from "../store/queriedKeys.js";

import type { Invoice } from "../types.js";

export type BatchOptions = {
  batchSize: number;
  dryRun: boolean;
  onlyWithoutQr: boolean;
  withBrasilApi: boolean; // dry-run only: allows fetching CNPJs outside the cache (free, but slow)
  budget?: number;
  maxLlmCalls: number;
  concurrency: number;
  shouldIngest?: boolean; // default true: registers the images in the folder before the batch
  images?: string[]; // chosen batch: only these images, in the given order
  shouldPrioritizeNonSupermarket?: boolean; // CNAE outside 4711/4712 goes first
};

export type Deps = {
  invoices: InvoiceStore;
  queriedKeys: QueriedKeys;
  brasilApi: IBrasilApiProvider;
  keyReader?: IAIKeyReaderProvider;
  infosimples?: IInfosimplesProvider;
  log?: (message: string) => void;
  rawDir?: string; // default: data/raw
};

export type BatchResult = {
  batchId: number;
  invoices: Invoice[]; // invoices in the batch (valid key, not duplicated, routable)
  discarded: Invoice[]; // candidates dropped on the way (rejected, no key, skipped)
  pendingLlmCount: number;
  pendingBrasilApiImages: string[]; // images without a cached BrasilAPI result (dry-run)
  infosimplesSpend: number;
  stopReason: string;
};
