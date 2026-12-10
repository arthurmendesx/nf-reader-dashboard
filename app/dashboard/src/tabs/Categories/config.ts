import { money } from "../../api";
import { type CategoryRow, percent } from "../../analytics";

export type CategoryFilters = Partial<Record<"uf" | "from" | "to", string>>;

export const UNCLASSIFIED = "não classificado";

// The unclassified lines have a null segment, so the name, not the segment, identifies a bar.
export const toSegmentName = ({ segment }: Pick<CategoryRow, "segment">) => segment ?? UNCLASSIFIED;

// The two questions of the screen. Incidence is per receipt, so it never sums to 100%;
// spend share is of the gross line value, so it does.
export const METRICS: {
  key: string;
  title: string;
  hint: (row: CategoryRow) => string;
  share: (row: CategoryRow) => number;
  label: (row: CategoryRow) => string;
}[] = [
  {
    key: "incidence",
    title: "Incidência nas notas",
    hint: ({ base_receipts }) => `% das ${base_receipts} notas com ao menos 1 item · não soma 100%`,
    share: ({ receipts, base_receipts }) => receipts / base_receipts,
    label: ({ receipts, base_receipts }) =>
      `${receipts} de ${base_receipts} · ${percent(receipts, base_receipts)}`,
  },
  {
    key: "spend",
    title: "Participação no gasto",
    hint: ({ base_spend }) => `% de ${money(base_spend)} · valor bruto das linhas`,
    share: ({ spend, base_spend }) => spend / base_spend,
    label: ({ spend, base_spend }) => `${money(spend)} · ${percent(spend, base_spend)}`,
  },
];

export const COLUMNS: {
  label: string;
  value: (row: CategoryRow) => string;
  isNumber?: boolean;
}[] = [
  { label: "Notas", value: ({ receipts }) => `${receipts}`, isNumber: true },
  {
    label: "Incidência",
    value: ({ receipts, base_receipts }) => percent(receipts, base_receipts),
    isNumber: true,
  },
  { label: "Lojas", value: ({ stores }) => `${stores}`, isNumber: true },
  { label: "Linhas", value: ({ lines }) => `${lines}`, isNumber: true },
  { label: "Gasto bruto", value: ({ spend }) => money(spend), isNumber: true },
  {
    label: "% do gasto",
    value: ({ spend, base_spend }) => percent(spend, base_spend),
    isNumber: true,
  },
];
