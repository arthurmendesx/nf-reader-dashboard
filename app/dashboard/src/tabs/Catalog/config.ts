import type { QueryParams, QueryResponse } from "../../analytics";

export type Catalog = QueryResponse<"catalogProducts">;

export type CatalogProduct = Catalog["rows"][number];

// The form's own fields; the page is chosen below the table.
export type Search = Omit<QueryParams<"catalogProducts">, "offset" | "limit">;

export const PAGE_SIZE = 100;

export const NO_CATEGORY = "sem categoria";

// One column per field; `value` renders the cell.
export const COLUMNS: { label: string; isNumber?: boolean; value: (product: CatalogProduct) => string }[] = [
  { label: "descrição", value: ({ description }) => description ?? "—" },
  { label: "marca", value: ({ brand }) => brand ?? "—" },
  {
    label: "categoria › subcategoria",
    value: ({ category, subcategory }) =>
      [category ?? NO_CATEGORY, subcategory].filter(Boolean).join(" › "),
  },
  { label: "segmento", value: ({ segment }) => segment ?? "—" },
  { label: "confiança", isNumber: true, value: ({ confidence }) => confidence?.toFixed(2) ?? "—" },
  { label: "notas", isNumber: true, value: ({ receipts }) => `${receipts}` },
];
