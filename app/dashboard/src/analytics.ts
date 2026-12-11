import type {
  QueryId,
  QueryParams,
  QueryResponse,
} from "../../api/src/analytics/contract";

import { API_URL, ApiError } from "./api";

// One route for every analytics visual: the API runs a registered SQL file by its id.
export type QueryResult<T> = { queryId: string; rows: T[]; ms: number };

const post = async (queryId: string, params: object) => {
  const response = await fetch(`${API_URL}/analytics/query`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ queryId, params }),
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok)
    throw new ApiError(
      `POST /analytics/query ${queryId}`,
      response.status,
      body.error ?? "unknown",
    );

  return body;
};

// Queries from before the contract: the caller states the row type.
export const query = async <T>(queryId: string, params: object = {}) =>
  (await post(queryId, params)) as QueryResult<T>;

// Contract queries: params and answer typed by app/api/src/analytics/contract.ts.
export const ask = async <Id extends QueryId>(
  queryId: Id,
  params: QueryParams<Id>,
) => (await post(queryId, params)) as QueryResponse<Id>;

export type { QueryParams, QueryResponse };

export type Sample = {
  receipts: number;
  ai_receipts: number;
  lines: number;
  stores: number;
  panelists: number;
  states: number;
  first_issued_on: string | null;
  last_issued_on: string | null;
  pct_with_brand: number;
  pct_with_ean: number;
};

export type SearchLine = QueryResponse<"searchLines">["rows"][number];
export type Bucket = SearchLine["bucket"];

export const percent = (part: number, whole: number) =>
  whole
    ? `${((100 * part) / whole).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
    : "—";

export const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR") : "—";

export const countDistinct = <T>(items: T[], key: (item: T) => unknown) =>
  new Set(items.map(key)).size;


export const excludedReceiptsLabel = (count: number) =>
  count > 0 ? ` · ${count} ${count === 1 ? "nota" : "notas"} sem itens fora da base` : "";
