import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";
import { z } from "zod";

import { paths } from "../../config.js";

const optionalText = z.string().trim().min(1).optional();
const optionalDate = z.iso.date().optional();

// Every query the dashboard can run: the SQL file and the params it accepts.
// The client sends only a query id and values; it never sends SQL.
const QUERIES = {
  sample: { file: "sample.sql", params: z.object({}) },

  "explorer-options": { file: "explorer-options.sql", params: z.object({}) },

  "explorer-search": {
    file: "explorer-search.sql",
    params: z.object({
      q: z.string().trim().max(100).default(""),
      segment: optionalText,
      category: optionalText,
      brand: optionalText,
      uf: optionalText,
      from: optionalDate,
      to: optionalDate,
    }),
  },

  categories: {
    file: "categories.sql",
    params: z.object({ uf: optionalText, from: optionalDate, to: optionalDate }),
  },

  "receipt-basket": {
    file: "receipt-basket.sql",
    params: z.object({ accessKey: z.string().regex(/^\d{44}$/) }),
  },
};

export type QueryId = keyof typeof QUERIES;

export const queryIds = Object.keys(QUERIES) as [QueryId, ...QueryId[]];

export const parseQueryParams = (queryId: QueryId, params: unknown) =>
  QUERIES[queryId].params.safeParse(params ?? {});

// DuckDB wants every named param bound, so an absent filter goes as NULL.
const toBindings = (queryId: QueryId, values: Record<string, string | undefined>) =>
  Object.fromEntries(
    Object.keys(QUERIES[queryId].params.shape).map((key) => [key, values[key] ?? null]),
  );

// A read-only connection per call: the build can swap the file between two queries.
export const runQuery = async (queryId: QueryId, values: Record<string, string | undefined>) => {
  const sql = await readFile(join(import.meta.dirname, QUERIES[queryId].file), "utf8");
  const instance = await DuckDBInstance.create(paths.analyticsDb, { access_mode: "READ_ONLY" });

  try {
    const connection = await instance.connect();
    const reader = await connection.runAndReadAll(sql, toBindings(queryId, values));

    return reader.getRowObjectsJson();
  } finally {
    instance.closeSync();
  }
};
