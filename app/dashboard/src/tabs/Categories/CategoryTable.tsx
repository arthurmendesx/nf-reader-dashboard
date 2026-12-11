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
}: {
  base: Base;
  segment: CategoryRow;
  categories: CategoryRow[];
}) => (
  <section className="panel scroll">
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
              {row.category ?? UNCLASSIFIED}
              <OpenTag {...row} />
            </td>
            {METRICS.map(({ key, share }) => (
              <td key={key} className="bar-cell">
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{
                      width: `${(100 * share(row, base)) / Math.max(...categories.map((other) => share(other, base)))}%`,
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
  </section>
);
