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

export type Line = {
  access_key: string;
  line_no: number;
  issued_on: string | null;
  store_uf: string | null;
  store_city: string | null;
  city_source: "registry" | "receipt" | null;
  issuer_cnpj: string;
  issuer_name: string | null;
  panelist_id: number;
  description: string | null;
  brand: string | null;
  category: string | null;
  segment: string | null;
  ean: string | null;
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  line_total: number | null;
};

export type Bucket = "ean" | "identified" | "description" | "all";

export type SearchLine = Line & { bucket: Bucket };

export const percent = (part: number, whole: number) =>
  whole
    ? `${((100 * part) / whole).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
    : "—";

export type FilterKind = "segment" | "category" | "brand" | "uf";

export type FilterOption = { kind: FilterKind; value: string; lines: number };

export const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR") : "—";

export const countDistinct = <T>(items: T[], key: (item: T) => unknown) =>
  new Set(items.map(key)).size;
