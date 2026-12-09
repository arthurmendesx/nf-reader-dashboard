import { schema } from "../../_database/index.js";
import { byInvoice, byPanelist } from "../../operations.js";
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

export const ePurchasedItem = schema.createEntity<PurchasedItem>().as({
  type: "PURCHASED_ITEM",

  getPartitionKey: ["PANELIST", ".panelistId"],
  getRangeKey: ["ITEM", ".accessKey", ".code"],

  rangeQueries: { byInvoice },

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
