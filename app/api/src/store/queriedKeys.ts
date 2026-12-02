import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

import { paths } from "../config.js";

export type QueryRecord = {
  accessKey: string;
  service: string;
  code: number;
  billable: boolean;
  price: number | null;
  image: string;
  timestamp: string;
};

// queried_keys.jsonl: history of every call. Only BILLED ones enter the dedup
// (an unbilled answer, such as 609 or 603, can be tried again).
export const createQueriedKeys = (file = paths.queriedKeys) => {
  const billedKeys = new Set<string>();

  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;

      const record = JSON.parse(line) as QueryRecord;

      if (record.billable) billedKeys.add(record.accessKey);
    }
  }

  return {
    has: (accessKey: string) => billedKeys.has(accessKey),
    total: () => billedKeys.size,
    register: (record: QueryRecord) => {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify(record)}\n`);

      if (record.billable) billedKeys.add(record.accessKey);
    },
  };
};

export type QueriedKeys = ReturnType<typeof createQueriedKeys>;
