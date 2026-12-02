import { toAsyncConfig, toInvoiceStepSchema } from "../../helper.js";

export const checkCompanyEvent = toAsyncConfig({
  type: "CHECK_COMPANY" as const,

  target: "pipeline",

  getSchema: toInvoiceStepSchema,
});
