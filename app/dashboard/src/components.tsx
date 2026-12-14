import type { ReactNode } from "react";

import { ApiError, type ApiResult } from "./api";

export const RouteInfo = ({ result }: { result: ApiResult<unknown> | null }) =>
  result && (
    <div className="query-info">
      <code>{result.route}</code>
      <span>{result.items.length} itens</span>
    </div>
  );

// A route that is not written yet answers 404 routeNotFound: the screen says which one.
export const ErrorBox = ({ error }: { error: Error | null }) => {
  if (!error) return null;

  if (error instanceof ApiError && error.code === "routeNotFound")
    return (
      <div className="notice">
        Esta tela espera a rota <code>{error.route.split("?")[0]}</code>, que ainda não existe
        na API.
      </div>
    );

  return (
    <div className="notice error">
      {error.message}. O <code>pnpm pipeline serve</code> está rodando?
    </div>
  );
};

export const Bars = ({
  rows,
  label = (count) => `${count}`,
}: {
  rows: [string, { count: number; total: number }][];
  label?: (count: number, total: number) => ReactNode;
}) => {
  const max = Math.max(1, ...rows.map(([, { count }]) => count));

  return (
    <ul className="bars">
      {rows.map(([name, { count, total }]) => (
        <li key={name}>
          <span className="bar-name">{name}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${(count / max) * 100}%` }} />
          </span>
          <span className="bar-value">{label(count, total)}</span>
        </li>
      ))}
    </ul>
  );
};

export const Toggle = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) => (
  <label className="toggle">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    {label}
  </label>
);

// Previous / next over a paged table; the totals above it never change by page.
export const Pager = ({
  offset,
  pageSize,
  total,
  unit,
  isDisabled,
  onChange,
}: {
  offset: number;
  pageSize: number;
  total: number;
  unit: string;
  isDisabled: boolean;
  onChange: (offset: number) => void;
}) => {
  if (total <= pageSize) return null;

  const last = Math.min(offset + pageSize, total);

  return (
    <nav className="toolbar" aria-label={`Páginas de ${unit}`}>
      <button disabled={isDisabled || offset === 0} onClick={() => onChange(offset - pageSize)}>
        ← Anteriores
      </button>
      <span className="muted">
        {offset + 1}–{last} de {total} {unit}
      </span>
      <button disabled={isDisabled || last >= total} onClick={() => onChange(offset + pageSize)}>
        Próximas →
      </button>
    </nav>
  );
};
