import { useState } from "react";

import { ask } from "../../analytics";
import { ErrorBox, Pager } from "../../components";
import { useDb } from "../../useDb";

import { Breakdowns } from "./Breakdowns";
import { ProductsTable } from "./ProductsTable";
import { SearchForm } from "./SearchForm";
import { PAGE_SIZE, type Search } from "./config";

// Every distinct product once, with how the classifier saw it: the screen for reviewing the
// classification, apart from the purchase lines of Explorer and Itens comprados.
export const CatalogTab = () => {
  const [search, setSearch] = useState<Search>({ needsReview: false });
  const [offset, setOffset] = useState(0);

  const params = { ...search, offset, limit: PAGE_SIZE };

  // The answer keeps the params it was asked with, so the page on screen comes from it.
  const { data, error, isLoading } = useDb(
    async () => ({ shown: params, ...(await ask("catalogProducts", params)) }),
    [JSON.stringify(params)],
  );

  const runSearch = (next: Search) => {
    setSearch(next);
    setOffset(0);
  };

  const category = data?.byCategory.find(({ groupKey }) => groupKey === data.shown.groupKey);

  return (
    <div className="stack">
      <SearchForm categories={data?.byCategory ?? []} onSearch={runSearch} />
      <ErrorBox error={error} />

      {isLoading && <p role="status" className="muted">Carregando…</p>}

      {data && (
        <div className={isLoading ? "stack is-loading" : "stack"} aria-busy={isLoading}>
          <p className="muted">
            {data.picked.products} produtos distintos · {data.picked.needsReview}{" "}
            {data.picked.needsReview === 1 ? "precisa" : "precisam"} de revisão
          </p>

          <div className="split">
            <section className="panel scroll">
              <ProductsTable products={data.rows} />
              <Pager
                offset={data.shown.offset}
                pageSize={PAGE_SIZE}
                total={data.picked.products}
                unit="produtos"
                isDisabled={isLoading}
                onChange={setOffset}
              />
            </section>

            <Breakdowns data={data} category={category?.label ?? null} />
          </div>
        </div>
      )}
    </div>
  );
};
