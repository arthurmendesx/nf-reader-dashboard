import type { NormalizedInvoice } from "../../../types.js";
import { schema } from "../../_database/index.js";

// A receipt with no SEFAZ answer, transcribed from the photo by AI. `confidence` (0-1) comes
// from checks on the transcription (steps/receiptConfidence.ts).
export type AIReading = {
  image: string;
  confidence: number | null;
  invoice: NormalizedInvoice;
};

// Dedup record: an access key is redeemed once, by one panelist, across the whole table.
export interface Invoice {
  accessKey: string;

  panelistId: number;
  redeemedAt: string;

  // Absent: the line-level invoice is the Infosimples answer in data/raw.
  aiReading?: AIReading;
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
