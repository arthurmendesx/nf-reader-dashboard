import { toAsyncConfig } from "../../helper.js";

export const validateReceiptEvent = toAsyncConfig({
  type: "VALIDATE_RECEIPT" as const,

  target: "pipeline",

  getSchema: (v) =>
    v.object({
      submissionId: v.string().min(1),
      panelistId: v.number().int(),
      qrText: v.string().min(1),
    }),
});
