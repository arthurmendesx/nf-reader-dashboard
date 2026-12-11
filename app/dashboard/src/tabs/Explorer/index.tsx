import { useState } from "react";

import { type Bucket, type SearchLine, ask, excludedReceiptsLabel } from "../../analytics";
import { ErrorBox } from "../../components";
import { SampleHeader } from "../../SampleHeader";
import { useDb } from "../../useDb";

import { Basket } from "./Basket";
import { BucketCards } from "./BucketCards";
import { Breakdowns } from "./Breakdowns";
import { LinesTable } from "./LinesTable";
import { Pager } from "./Pager";
import { SearchForm } from "./SearchForm";
import { PAGE_SIZE, type Search } from "./config";

// Free search over every real receipt line: brand, product or EAN, plus filters.
export const ExplorerTab = () => {
  const [search, setSearch] = useState<Search>({});
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [offset, setOffset] = useState(0);
  const [selectedLine, setSelectedLine] = useState<SearchLine | null>(null);

  const params = { ...search, bucket: bucket ?? undefined, offset, limit: PAGE_SIZE };

  // The answer keeps the params it was asked with: page and bucket on screen come from it,
  // not from the click that may still be loading.
  const { data, error, isLoading } = useDb(
    async () => ({ shown: params, ...(await ask("searchLines", params)) }),
    [JSON.stringify(params)],
  );

  const runSearch = (next: Search) => {
    setSearch(next);
    setBucket(null);
    setOffset(0);
    setSelectedLine(null);
  };

  const selectBucket = (next: Bucket | null) => {
    setBucket(next);
    setOffset(0);
    setSelectedLine(null);
  };

  const turnPage = (next: number) => {
    setOffset(next);
    setSelectedLine(null);
  };

  return (
    <div className="stack">
      <SampleHeader />
      <SearchForm onSearch={runSearch} />
      <ErrorBox error={error} />

      {isLoading && <p role="status" className="muted">Carregando…</p>}

      {/* The previous answer stays on screen while a page loads, so the view keeps its place,
          but dimmed and closed to clicks and keys until the new one arrives. */}
      {data && (
        <div className={isLoading ? "stack is-loading" : "stack"} aria-busy={isLoading}>
          <p className="muted">Notas no recorte: {data.base.receipts} · Com itens correspondentes: {data.matchedReceipts}{excludedReceiptsLabel(data.base.noItemsExcluded)}</p>
          <BucketCards
            buckets={data.buckets}
            selected={data.shown.bucket ?? null}
            isDisabled={isLoading}
            onSelect={selectBucket}
          />
          <p className="muted">Clique numa linha para ver a nota inteira.</p>
          {data.picked.lines > 0 && <Breakdowns picked={data.picked} />}

          <div className={selectedLine ? "explorer-split" : "stack"}>
            <section className="panel scroll">
              <LinesTable lines={data.rows} selected={selectedLine} onSelect={setSelectedLine} />
              <Pager
                offset={data.shown.offset}
                pageSize={PAGE_SIZE}
                total={data.picked.lines}
                isDisabled={isLoading}
                onChange={turnPage}
              />
            </section>

            {selectedLine && (
              <Basket accessKey={selectedLine.accessKey} lineNo={selectedLine.lineNo} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
