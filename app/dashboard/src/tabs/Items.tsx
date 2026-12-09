import { useState } from "react";

import {
  type PurchasedItem,
  SEGMENTS,
  api,
  groupCount,
  money,
  sum,
} from "../api";
import { Bars, ErrorBox, RouteInfo } from "../components";
import { useDb } from "../useDb";

type Filter = "category" | "segment";

// GET /items?queryType=category|segment&value=[&panelistId=], backed by Index1/Index2.
export const ItemsTab = () => {
  const [filter, setFilter] = useState<Filter>("segment");
  const [value, setValue] = useState<string>(SEGMENTS[0]);
  const [panelistId, setPanelistId] = useState("");

  // No key answers "every category": the picker reads them from the catalog.
  const products = useDb(() => api.products(), []);
  const categories = [
    ...new Set((products.data?.items ?? []).map(({ category }) => category)),
  ].sort();

  const { data, error } = useDb(
    () => api.items({ queryType: filter, value, panelistId }),
    [filter, value, panelistId],
  );

  const items = data?.items ?? [];

  const changeFilter = (next: Filter) => {
    setFilter(next);
    setValue(next === "segment" ? SEGMENTS[0] : (categories[0] ?? ""));
  };

  return (
    <div className="stack">
      <section className="panel toolbar">
        <label>
          filtrar por
          <select
            value={filter}
            onChange={(event) => changeFilter(event.target.value as Filter)}
          >
            <option value="segment">segmento</option>
            <option value="category">categoria</option>
          </select>
        </label>

        {filter === "segment" ? (
          <select
            value={value}
            onChange={(event) => setValue(event.target.value)}
          >
            {SEGMENTS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          // Category is free text: suggestions come from the catalog once /products exists.
          <>
            <input
              list="categories"
              placeholder="categoria (ex.: queijos)"
              value={value}
              onChange={(event) => setValue(event.target.value.trim())}
            />
            <datalist id="categories">
              {categories.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </>
        )}

        <input
          inputMode="numeric"
          placeholder="painelista (opcional)"
          value={panelistId}
          onChange={(event) => setPanelistId(event.target.value.trim())}
        />
      </section>

      <RouteInfo result={data} />
      <ErrorBox error={error} />

      {data && (
        <div className="split">
          <section className="panel">
            <h3>
              {items.length} itens · {money(sum(items, ({ total }) => total))}
            </h3>
            <ItemTable items={items} />
          </section>

          <section className="panel">
            <h3>{filter === "category" ? "Por segmento" : "Por categoria"}</h3>
            <Bars
              rows={groupCount(
                items,
                (item) =>
                  (filter === "category" ? item.segment : item.category) ??
                  "sem categoria",
              )}
              label={(count, total) => `${count} · ${money(total)}`}
            />
          </section>
        </div>
      )}
    </div>
  );
};

export const ItemTable = ({ items }: { items: PurchasedItem[] }) =>
  items.length ? (
    <table>
      <thead>
        <tr>
          <th>painelista</th>
          <th>descrição</th>
          <th>categoria</th>
          <th>segmento</th>
          <th>emissão</th>
          <th className="num">total</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={`${item.panelistId}${item.accessKey}${item.code}`}>
            <td>{item.panelistId}</td>
            <td>{item.description}</td>
            <td>
              {item.category ?? <span className="muted">sem categoria</span>}
            </td>
            <td>{item.segment ?? "—"}</td>
            <td>{item.issuedAt?.slice(0, 10)}</td>
            <td className="num">{money(item.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p className="muted">Nenhum item para este filtro.</p>
  );
