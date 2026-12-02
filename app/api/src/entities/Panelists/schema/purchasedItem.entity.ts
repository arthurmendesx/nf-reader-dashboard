import { schema } from "../../_database/index.js";
import type { ProductSegment } from "../../Products/index.js";

export interface PurchasedItem {
  panelistId: number;
  accessKey: string;
  code: string;

  description: string;
  quantity: number;
  total: number;
  issuedAt: string;

  // Copied from Product when the invoice is classified: the classification at purchase time,
  // so purchases can be indexed by it. null until then, which keeps the item out of the indexes.
  category: string | null;
  segment: ProductSegment | null;
}

// Both indexes range by panelist then date, so one panelist is one prefix in either.
const byPanelist = {
  operation: "begins_with",
  getValues: ({ panelistId }: Pick<PurchasedItem, "panelistId">) => ({
    value: `${panelistId}#`,
  }),
} as const;

export const ePurchasedItem = schema.createEntity<PurchasedItem>().as({
  type: "PURCHASED_ITEM",

  getPartitionKey: ["PANELIST", ".panelistId"],
  getRangeKey: ["ITEM", ".accessKey", ".code"],

  rangeQueries: {
    // the range key starts with the access key, so one invoice is one prefix
    byInvoice: {
      operation: "begins_with",
      getValues: ({ accessKey }: Pick<PurchasedItem, "accessKey">) => ({
        value: `ITEM#${accessKey}#`,
      }),
    },
  },

  indexes: {
    byCategory: {
      getPartitionKey: ["CATEGORY", ".category"],
      getRangeKey: [".panelistId", ".issuedAt"],
      index: "Index1",

      rangeQueries: { byPanelist },
    },

    bySegment: {
      getPartitionKey: ["SEGMENT", ".segment"],
      getRangeKey: [".panelistId", ".issuedAt"],
      index: "Index2",

      rangeQueries: { byPanelist },
    },
  },
});
