import { money } from "../../api";
import { type QueryParams, type QueryResponse, percent } from "../../analytics";

export type CategoryFilters = Pick<
  QueryParams<"categories">,
  "storeUf" | "from" | "to" | "selGroup" | "region" | "residenceUf" | "ageBand" | "gender"
>;

export type CategoryRow = QueryResponse<"categories">["rows"][number];

export type Base = QueryResponse<"categories">["base"];

export const UNCLASSIFIED = "não classificado";

// The unclassified lines have a null segment, so the name, not the segment, identifies a bar.
export const toSegmentName = ({ segment }: Pick<CategoryRow, "segment">) =>
  segment ?? UNCLASSIFIED;

// The two questions of the screen. Incidence is per receipt, so it never sums to 100%;
// spend share is of the gross line value, so it does.
export const METRICS: {
  key: string;
  title: string;
  hint: (base: Base) => string;
  share: (row: CategoryRow, base: Base) => number;
  label: (row: CategoryRow, base: Base) => string;
}[] = [
  {
    key: "incidence",
    title: "Incidência nas notas",
    hint: (base) =>
      `% das ${base.receipts} notas com ao menos 1 item · não soma 100%`,
    share: (row, base) => row.receipts / base.receipts,
    label: (row, base) =>
      `${row.receipts} de ${base.receipts} · ${percent(row.receipts, base.receipts)}`,
  },
  {
    key: "spend",
    title: "Participação no gasto",
    hint: (base) => `% de ${money(base.spend)} · valor bruto das linhas`,
    share: (row, base) => base.spend ? row.spend / base.spend : 0,
    label: (row, base) =>
      `${money(row.spend)} · ${percent(row.spend, base.spend)}`,
  },
];

export const COLUMNS: {
  label: string;
  value: (row: CategoryRow, base: Base) => string;
  isNumber?: boolean;
}[] = [
  { label: "Notas", value: ({ receipts }) => `${receipts}`, isNumber: true },
  {
    label: "Incidência",
    value: (row, base) => percent(row.receipts, base.receipts),
    isNumber: true,
  },
  { label: "Lojas", value: ({ stores }) => `${stores}`, isNumber: true },
  { label: "Linhas", value: ({ lines }) => `${lines}`, isNumber: true },
  { label: "Gasto bruto", value: ({ spend }) => money(spend), isNumber: true },
  {
    label: "% do gasto",
    value: (row, base) => percent(row.spend, base.spend),
    isNumber: true,
  },
];
