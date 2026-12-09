// Every screen reads through the API (app/api, `pnpm pipeline serve`), never DynamoDB directly.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3333";

export const STEPS = [
  "validate_receipt",
  "check_company",
  "fetch_invoice",
  "classify_items",
  "done",
] as const;

export const SEGMENTS = [
  "alimentação",
  "bebidas",
  "higiene",
  "limpeza",
  "casa",
  "saúde",
  "pet",
  "outros",
] as const;

export type Step = (typeof STEPS)[number];

export type SubmissionItem = {
  description: string;
  total: number;
  brand: string | null;
  category: string | null;
  segment: string | null;
  needsReview: boolean;
};

export type Submission = {
  id: string;
  panelistId: number;
  qrText: string;
  step: Step;
  error: string | null;
  accessKey: string | null;
  storeName: string | null;
  total: number | null;
  items: SubmissionItem[];
  createdAt: string;
  updatedAt: string;
};

export type PurchasedItem = {
  panelistId: number;
  accessKey: string;
  code: string;
  description: string;
  quantity: number;
  total: number;
  issuedAt: string;
  category: string | null;
  segment: string | null;
};

export type Product = {
  cnpjRoot: string;
  code: string;
  description: string;
  brand: string | null;
  category: string;
  segment: string | null;
  confidence: number;
  needsReview: boolean;
};

export type Invoice = { accessKey: string; panelistId: number; redeemedAt: string };

// The route that answered, so each screen shows which API call it depends on.
export type ApiResult<T> = { route: string; items: T[] };

export class ApiError extends Error {
  constructor(
    public route: string,
    public status: number,
    public code: string,
  ) {
    super(`${route} → ${status} ${code}`);
  }
}

type Search = Record<string, string | undefined>;

const toRoute = (path: string, search: Search = {}) => {
  const params = new URLSearchParams(
    Object.entries(search).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();

  return params ? `${path}?${params}` : path;
};

const get = async <T>(route: string): Promise<T> => {
  const response = await fetch(`${API_URL}${route}`);
  const body = await response.json().catch(() => ({}));

  if (!response.ok) throw new ApiError(`GET ${route}`, response.status, body.error ?? "unknown");

  return body as T;
};

// A list route may answer a plain array or the lib's `{ items, paginationToken }`.
const list = async <T>(path: string, search?: Search): Promise<ApiResult<T>> => {
  const route = toRoute(path, search);
  const body = await get<T[] | { items: T[] }>(route);

  return { route: `GET ${route}`, items: Array.isArray(body) ? body : body.items };
};

export const api = {
  // ready
  submissions: (limit: number) => list<Submission>("/submissions", { limit: `${limit}` }),
  submission: (id: string) => get<Submission>(`/submissions/${id}`),

  items: (filter: { queryType: "category" | "segment"; value: string; panelistId?: string }) =>
    list<PurchasedItem>("/items", filter),

  // waiting for Arthur's routes
  products: (limit = 100, needsReview = false) =>
    list<Product>("/products", { limit: `${limit}`, needsReview: needsReview ? "true" : undefined }),
  invoices: (limit = 50, panelistId?: string) =>
    list<Invoice>("/invoices", { limit: `${limit}`, panelistId }),
  invoiceItems: (accessKey: string) => list<PurchasedItem>(`/invoices/${accessKey}/items`),
};

export const money = (value: number | null | undefined) =>
  value == null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const time = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" }) : "—";

export const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0);

export const groupCount = <T,>(items: T[], key: (item: T) => string) => {
  const groups = new Map<string, { count: number; total: number }>();

  for (const item of items) {
    const group = groups.get(key(item)) ?? { count: 0, total: 0 };

    group.count++;
    group.total += (item as { total?: number }).total ?? 0;
    groups.set(key(item), group);
  }

  return [...groups].sort((a, b) => b[1].count - a[1].count);
};
