import { money } from "../../api";
import { type Bucket, type FilterKind, type SearchLine, date } from "../../analytics";

export type Search = Partial<Record<FilterKind | "q" | "from" | "to", string>>;

export const FILTERS: { kind: FilterKind; label: string }[] = [
  { kind: "segment", label: "Segmento" },
  { kind: "category", label: "Categoria" },
  { kind: "brand", label: "Marca" },
  { kind: "uf", label: "UF da loja" },
];

export const BUCKETS: Record<Bucket, { label: string; hint: string; className: string }> = {
  ean: {
    label: "Produto identificado por EAN",
    hint: "o EAN é exatamente o buscado; a marca pode não ter sido classificada",
    className: "done",
  },
  identified: {
    label: "Marca identificada",
    hint: "o classificador confirmou a marca",
    className: "done",
  },
  description: {
    label: "Possível correspondência",
    hint: "só a descrição da nota contém as palavras; a marca não foi confirmada",
    className: "running",
  },
  all: { label: "Todas as linhas", hint: "sem busca: tudo o que passa nos filtros", className: "" },
};

export const COLUMNS: { label: string; value: (line: SearchLine) => string; isNumber?: boolean }[] = [
  { label: "Descrição na nota", value: ({ description }) => description ?? "—" },
  { label: "Marca", value: ({ brand }) => brand ?? "—" },
  { label: "Categoria", value: ({ category }) => category ?? "—" },
  { label: "Loja", value: ({ issuer_name }) => issuer_name ?? "—" },
  {
    label: "Local",
    value: ({ store_city, store_uf }) => [store_city, store_uf].filter(Boolean).join(" · "),
  },
  { label: "Emissão", value: ({ issued_on }) => date(issued_on) },
  {
    label: "Qtd",
    value: ({ quantity, unit }) => `${quantity ?? "—"} ${unit ?? ""}`,
    isNumber: true,
  },
  { label: "Preço unit.", value: ({ unit_price }) => money(unit_price), isNumber: true },
  { label: "Total", value: ({ line_total }) => money(line_total), isNumber: true },
];
