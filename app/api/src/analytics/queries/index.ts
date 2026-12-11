import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  type DuckDBConnection,
  DuckDBInstance,
  type DuckDBValue,
} from "@duckdb/node-api";
import { z } from "zod";

import { paths } from "../../config.js";
import { QUERY_CONTRACT, selection } from "../contract.js";

const optionalText = z.string().trim().min(1).optional();
const optionalDate = z.iso.date().optional();

// Queries from before the contract, with their own row shapes. They answer `{ rows }`.
const LEGACY_QUERIES = {
  sample: { file: "sample.sql", params: z.object({}) },

  explorerOptions: { file: "explorerOptions.sql", params: z.object({}) },

  explorerSearch: {
    file: "explorerSearch.sql",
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
};

type ContractQueryId = keyof typeof QUERY_CONTRACT;

type LegacyQueryId = keyof typeof LEGACY_QUERIES;

export type QueryId = ContractQueryId | LegacyQueryId;

type Values = Record<string, DuckDBValue | undefined>;

// The client sends only a query id and values; it never sends SQL.
export const queryIds = [
  ...Object.keys(QUERY_CONTRACT),
  ...Object.keys(LEGACY_QUERIES),
] as [QueryId, ...QueryId[]];

const isContractQuery = (queryId: QueryId): queryId is ContractQueryId =>
  queryId in QUERY_CONTRACT;

const paramsOf = (queryId: QueryId) =>
  isContractQuery(queryId)
    ? QUERY_CONTRACT[queryId].params
    : LEGACY_QUERIES[queryId].params;

export const parseQueryParams = (queryId: QueryId, params: unknown) =>
  paramsOf(queryId).safeParse(params ?? {});

// DuckDB wants every named param bound, so an absent value goes as NULL.
const toBindings = (keys: string[], values: Values) =>
  Object.fromEntries(keys.map((key) => [key, values[key] ?? null]));

const run = async (
  connection: DuckDBConnection,
  file: string,
  keys: string[],
  values: Values,
) => {
  const sql = await readFile(join(import.meta.dirname, file), "utf8");
  const reader = await connection.runAndReadAll(sql, toBindings(keys, values));

  return reader.getRowObjectsJson();
};

// A contract query answers one row holding its own top-level fields; the snapshot and the
// base (R after the same selection) are added here, the same way for every query.
const runContractQuery = async (
  connection: DuckDBConnection,
  queryId: ContractQueryId,
  values: Values,
) => {
  // One connection runs one statement at a time, so the three reads are sequential.
  const [answer] = await run(
    connection,
    `${queryId}.sql`,
    Object.keys(QUERY_CONTRACT[queryId].params.shape),
    values,
  );
  const [base] = await run(
    connection,
    "base.sql",
    Object.keys(selection.shape),
    values,
  );
  const [snapshot] = await run(connection, "snapshot.sql", [], {});

  return { snapshot, ...base, ...answer };
};

// A read-only connection per call: the build can swap the file between two queries.
export const runQuery = async (
  queryId: QueryId,
  values: Values,
  file = paths.analyticsDb,
) => {
  const instance = await DuckDBInstance.create(file, {
    access_mode: "READ_ONLY",
  });

  try {
    const connection = await instance.connect();

    if (isContractQuery(queryId))
      return await runContractQuery(connection, queryId, values);

    const { file, params } = LEGACY_QUERIES[queryId];

    return {
      rows: await run(connection, file, Object.keys(params.shape), values),
    };
  } finally {
    instance.closeSync();
  }
};
