import { z } from "zod";

import type { QueueTarget } from "../queue/index.js";

export type EventConfig = {
  type: string;
  target: QueueTarget;
  getSchema: (v: typeof z) => z.ZodType;
};

// Keeps the literal `type` so the event union and its payloads can be inferred.
export const toAsyncConfig = <Config extends EventConfig>(config: Config) =>
  config;

// Every step after the receipt is read carries the same three fields.
export const toInvoiceStepSchema = (v: typeof z) =>
  v.object({
    submissionId: v.string().min(1),
    panelistId: v.number().int(),
    accessKey: v.string().length(44),
  });
