import { useState } from "react";
import { ask, percent } from "../../analytics";
import { ErrorBox } from "../../components";
import { useDb } from "../../useDb";
import type { CategoryFilters } from "./config";
import {
  type Base,
  type CategoryRow,
  COLUMNS,
  METRICS,
  UNCLASSIFIED,
} from "./config";

// A raw label (pending or never mapped) keeps its own name; a mapped one may still hold lines
// the map has not approved.
const OpenTag = ({ groupKey, openLines }: CategoryRow) =>
  (groupKey.startsWith("raw:") || openLines > 0) && (
    <span className="tag">
      {groupKey.startsWith("raw:") ? "fora do mapa" : "não revisado"}
    </span>
  );

// The categories of one segment: incidence and spend share drawn as bars scaled to the
// segment's largest category, with every count beside them so no share loses its base.
export const CategoryTable = ({
  base,
  segment,
  categories,
  filters,
}: {
  base: Base;
  segment: CategoryRow;
  categories: CategoryRow[];
  filters: CategoryFilters;
}) => {
  const [selected, setSelected] = useState<CategoryRow | null>(null);
  return <section className="panel scroll">
    <h3>
      {segment.segment ?? UNCLASSIFIED}: {categories.length} categorias
    </h3>
    <p className="muted">
      {segment.receipts} de {base.receipts} notas têm ao menos 1 item do
      segmento. Uma nota com duas categorias conta nas duas.
    </p>

    <table className="categories">
      <thead>
        <tr>
          <th>Categoria</th>
          {METRICS.map(({ key, title }) => (
            <th key={key}>{title}</th>
          ))}
          {COLUMNS.map(({ label, isNumber }) => (
            <th key={label} className={isNumber ? "num" : ""}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {categories.map((row) => (
          <tr key={row.groupKey}>
            <td>
              <button type="button" onClick={() => setSelected(row)}>{row.category ?? UNCLASSIFIED}</button>
              <OpenTag {...row} />
            </td>
            {METRICS.map(({ key, share }) => (
              <td key={key} className="bar-cell">
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{
                      width: `${100 * share(row, base)}%`,
                    }}
                  />
                </span>
              </td>
            ))}
            {COLUMNS.map(({ label, value, isNumber }) => (
              <td key={label} className={isNumber ? "num" : ""}>
                {value(row, base)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    {selected && <Brands key={selected.groupKey} filters={filters} row={selected} />}
  </section>;
};

const Brands = ({ filters, row }: { filters: CategoryFilters; row: CategoryRow }) => {
  const { data, error } = useDb(() => ask("categoryBrands", { ...filters, groupKey: row.groupKey }), []);
  return <section aria-live="polite">
    <h3>Marcas em {row.category ?? UNCLASSIFIED}</h3>
    <ErrorBox error={error} />
    {!data && !error && <p>Carregando marcas…</p>}
    {data && <>
      <p>{data.category.receipts} {data.category.receipts === 1 ? "nota" : "notas"} da categoria em {data.base.receipts} {data.base.receipts === 1 ? "nota" : "notas"} do recorte.</p>
      <table><thead><tr><th>Marca</th><th>Notas</th><th>% das notas da categoria</th><th>% das notas do recorte</th></tr></thead>
        <tbody>{data.rows.map(item => <tr key={JSON.stringify(item.brand)}>
          <td>{item.brand ?? "Sem marca identificada"}</td><td>{item.receipts}</td>
          <td>{percent(item.receipts, data.category.receipts)}</td><td>{percent(item.receipts, data.base.receipts)}</td>
        </tr>)}</tbody></table>
    </>}
  </section>;
};
