import { schema } from "../../_database/index.js";

// Dedup record: an access key is redeemed once, by one panelist, across the whole table.
export interface Invoice {
  accessKey: string;

  panelistId: number;
  redeemedAt: string;
}

export const eInvoice = schema.createEntity<Invoice>().as({
  type: "INVOICE",

  getPartitionKey: ["INVOICE", ".accessKey"],
  getRangeKey: ["#DATA"],

  autoGen: {
    onCreate: {
      redeemedAt: "timestamp",
    },
  },

  indexes: {
    byPanelist: {
      getPartitionKey: ["PANELIST", ".panelistId"],
      getRangeKey: [".redeemedAt"],
      index: "Index1",
    },
  },
});
