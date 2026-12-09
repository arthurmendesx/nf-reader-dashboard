import { PurchasedItem } from "./Panelists";

// Both indexes range by panelist then date, so one panelist is one prefix in either.
export const byPanelist = {
  operation: "begins_with",
  getValues: ({ panelistId }: Pick<PurchasedItem, "panelistId">) => ({
    value: `${panelistId}#`,
  }),
} as const;

// the range key starts with the access key, so one invoice is one prefix
export const byInvoice = {
  operation: "begins_with",

  getValues: ({ accessKey }: Pick<PurchasedItem, "accessKey">) => ({
    value: `ITEM#${accessKey}#`,
  }),
} as const;
