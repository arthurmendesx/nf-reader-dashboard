import { schema } from "../../_database/index.js";
import type { ProductSegment } from "../../Products/index.js";

export const SUBMISSION_STEPS = [
  "validate_receipt",
  "check_company",
  "fetch_invoice",
  "classify_items",
  "done",
] as const;

export type SubmissionStep = (typeof SUBMISSION_STEPS)[number];

export type SubmissionItem = {
  description: string;
  total: number;

  brand: string | null;
  category: string | null;
  segment: ProductSegment | null;
  needsReview: boolean;
};

// One receipt sent by a panelist, followed step by step by the queue actions.
// `error` holds the reason code of the step that stopped it; the step tells where.
export interface Submission {
  id: string;
  panelistId: number;
  qrText: string;

  step: SubmissionStep;
  error: string | null;

  accessKey: string | null;
  storeName: string | null;
  total: number | null;
  items: SubmissionItem[];

  createdAt: string;
  updatedAt: string;
}

export const eSubmission = schema.createEntity<Submission>().as({
  type: "SUBMISSION",

  getPartitionKey: ["SUBMISSION", ".id"],
  getRangeKey: ["#DATA"],

  autoGen: {
    onCreate: {
      id: "KSUID",
      createdAt: "timestamp",
      updatedAt: "timestamp",
    },

    onUpdate: {
      updatedAt: "timestamp",
    },
  },
});
