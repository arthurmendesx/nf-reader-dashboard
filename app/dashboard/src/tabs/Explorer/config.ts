import { money } from "../../api";
import { type Bucket, type QueryParams, type SearchLine, date } from "../../analytics";

// The form's own fields; bucket and page are chosen below it.
export type Search = Omit<QueryParams<"searchLines">, "bucket" | "offset" | "limit">;

export const PAGE_SIZE = 100;

export const FILTERS: { kind: "segment" | "groupKey" | "brand" | "storeUf"; label: string }[] = [
  { kind: "segment", label: "Segmento" },
  { kind: "groupKey", label: "Categoria" },
  { kind: "brand", label: "Marca" },
  { kind: "storeUf", label: "UF da loja" },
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
  { label: "Loja", value: ({ issuerName }) => issuerName ?? "—" },
  {
    label: "Local",
    value: ({ storeCity, storeUf }) => [storeCity, storeUf].filter(Boolean).join(" · "),
  },
  { label: "Emissão", value: ({ issuedOn }) => date(issuedOn) },
  {
    label: "Qtd",
    value: ({ quantity, unit }) => `${quantity ?? "—"} ${unit ?? ""}`,
    isNumber: true,
  },
  { label: "Preço unit.", value: ({ unitPrice }) => money(unitPrice), isNumber: true },
  { label: "Total", value: ({ lineTotal }) => money(lineTotal), isNumber: true },
];
