import type { CategoryRow } from "../../analytics";

import { COLUMNS, METRICS, UNCLASSIFIED } from "./config";

const STATUS_TAGS = { pending: "pendente", proposed: "não revisado", unmapped: "sem mapa" };

const OpenTags = ({ statuses }: Pick<CategoryRow, "statuses">) =>
  Object.entries(STATUS_TAGS)
    .filter(([status]) => statuses.includes(status as keyof typeof STATUS_TAGS))
    .map(([status, label]) => (
      <span key={status} className="tag">
        {label}
      </span>
    ));

// The categories of one segment: incidence and spend share drawn as bars scaled to the
// segment's largest category, with every count beside them so no share loses its base.
export const CategoryTable = ({
  segment,
  categories,
}: {
  segment: CategoryRow;
  categories: CategoryRow[];
}) => (
  <section className="panel scroll">
    <h3>
      {segment.segment ?? UNCLASSIFIED}: {categories.length} categorias
    </h3>
    <p className="muted">
      {segment.receipts} de {segment.base_receipts} notas têm ao menos 1 item do segmento. Uma
      nota com duas categorias conta nas duas.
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
          <tr key={row.category_id ?? row.category ?? UNCLASSIFIED}>
            <td>
              {row.category ?? UNCLASSIFIED}
              <OpenTags statuses={row.statuses} />
            </td>
            {METRICS.map(({ key, share }) => (
              <td key={key} className="bar-cell">
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{
                      width: `${(100 * share(row)) / Math.max(...categories.map(share))}%`,
                    }}
                  />
                </span>
              </td>
            ))}
            {COLUMNS.map(({ label, value, isNumber }) => (
              <td key={label} className={isNumber ? "num" : ""}>
                {value(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </section>
);
