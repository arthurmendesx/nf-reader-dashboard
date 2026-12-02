import { toAsyncConfig, toInvoiceStepSchema } from "../../helper.js";

export const fetchInvoiceEvent = toAsyncConfig({
  type: "FETCH_INVOICE" as const,

  target: "pipeline",

  getSchema: toInvoiceStepSchema,
});
