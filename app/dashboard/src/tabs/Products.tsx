import { useState } from "react";

import { api, groupCount } from "../api";
import { Bars, ErrorBox, RouteInfo, Toggle } from "../components";
import { useDb } from "../useDb";

// GET /products?limit=[&needsReview=true]: recent via TypeIndex, review queue via sparse Index1.
export const ProductsTab = () => {
  const [search, setSearch] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);

  const { data, error } = useDb(() => api.products(100, onlyReview), [onlyReview]);

  // DynamoDB has no "contains": text search runs here, over the page that came back.
  const products = (data?.items ?? []).filter((product) =>
      `${product.description} ${product.brand ?? ""} ${product.category}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  return (
    <div className="stack">
      <section className="panel toolbar">
        <input
          placeholder="buscar descrição, marca ou categoria"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Toggle label="só needsReview" checked={onlyReview} onChange={setOnlyReview} />
      </section>

      <RouteInfo result={data} />
      <ErrorBox error={error} />

      {data && (
        <div className="split">
          <section className="panel">
            <h3>{products.length} produtos</h3>
            <table>
              <thead>
                <tr>
                  <th>descrição</th>
                  <th>marca</th>
                  <th>categoria</th>
                  <th>segmento</th>
                  <th className="num">confiança</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr
                    key={`${product.cnpjRoot}${product.code}`}
                    className={product.needsReview ? "review" : ""}
                  >
                    <td>{product.description}</td>
                    <td>{product.brand ?? "—"}</td>
                    <td>{product.category}</td>
                    <td>{product.segment ?? <span className="muted">sem segmento</span>}</td>
                    <td className="num">{product.confidence?.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h3>Por segmento</h3>
            <Bars rows={groupCount(products, ({ segment }) => segment ?? "sem segmento")} />
            <h3>Categorias mais frequentes</h3>
            <Bars rows={groupCount(products, ({ category }) => category).slice(0, 15)} />
          </section>
        </div>
      )}
    </div>
  );
};
