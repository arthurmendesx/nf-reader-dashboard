import { money } from "../../api";
import { type QueryParams, type QueryResponse, date } from "../../analytics";

export type Audience = QueryResponse<"brief">;

export type AudienceMember = Audience["rows"][number];

export type FilterOption = QueryResponse<"filterOptions">["rows"][number];

// The purchase rule and the profile; the page is chosen below the table.
export type AudienceRule = Pick<
  QueryParams<"brief">,
  | "groupKey"
  | "subcategory"
  | "brand"
  | "from"
  | "selGroup"
  | "region"
  | "residenceUf"
  | "ageBand"
  | "gender"
>;

export const PAGE_SIZE = 100;

export const PROFILE_FIELDS = [
  { kind: "gender", label: "Gênero" },
  { kind: "ageBand", label: "Faixa etária" },
  { kind: "selGroup", label: "SEL" },
  { kind: "region", label: "Região de residência" },
  { kind: "residenceUf", label: "UF de residência" },
] as const;

export const PERIODS = [
  { days: 30, label: "últimos 30 dias" },
  { days: 90, label: "últimos 90 dias" },
  { days: 180, label: "últimos 180 dias" },
  { days: 365, label: "últimos 365 dias" },
];

// The local day, not the UTC one: at night they differ in Brazil.
export const toDaysAgo = (days: number) => {
  const day = new Date();

  day.setDate(day.getDate() - days);

  return day.toLocaleDateString("sv-SE");
};

// What the audience would be called as a group: "Consumidores de dove · xampus".
export const toAudienceName = (
  { groupKey, subcategory, brand }: AudienceRule,
  categories: FilterOption[],
) => {
  const category = categories.find(({ value }) => value === groupKey)?.label;
  const focus = [brand, subcategory ?? category].filter(Boolean).join(" · ");

  return focus ? `Consumidores de ${focus}` : "Todos os compradores";
};

export const COLUMNS: {
  label: string;
  isNumber?: boolean;
  value: (member: AudienceMember) => string;
}[] = [
  { label: "painelista", value: ({ panelistId }) => `${panelistId}` },
  { label: "gênero", value: ({ profile }) => profile?.gender ?? "—" },
  { label: "idade", value: ({ profile }) => profile?.ageBand ?? "—" },
  { label: "SEL", value: ({ profile }) => profile?.selGroup ?? "—" },
  { label: "UF", value: ({ profile }) => profile?.residenceUf ?? "—" },
  { label: "notas", isNumber: true, value: ({ receipts }) => `${receipts}` },
  { label: "itens", isNumber: true, value: ({ lines }) => `${lines}` },
  { label: "gasto", isNumber: true, value: ({ spend }) => money(spend) },
  { label: "última compra", value: ({ lastPurchaseOn }) => date(lastPurchaseOn) },
  { label: "comprou", value: ({ products }) => products.join(", ") || "—" },
];
