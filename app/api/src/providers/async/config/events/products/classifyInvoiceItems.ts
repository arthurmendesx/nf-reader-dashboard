import { toAsyncConfig, toInvoiceStepSchema } from "../../helper.js";

export const classifyInvoiceItemsEvent = toAsyncConfig({
  type: "CLASSIFY_INVOICE_ITEMS" as const,

  target: "pipeline",

  getSchema: toInvoiceStepSchema,
});
