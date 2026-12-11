import { useState } from "react";

import { type Bucket, type SearchLine, ask, excludedReceiptsLabel } from "../../analytics";
import { ErrorBox } from "../../components";
import { SampleHeader } from "../../SampleHeader";
import { useDb } from "../../useDb";

import { Basket } from "./Basket";
import { BucketCards } from "./BucketCards";
import { Breakdowns } from "./Breakdowns";
import { LinesTable } from "./LinesTable";
import { SearchForm } from "./SearchForm";
import type { Search } from "./config";

// Free search over every real receipt line: brand, product or EAN, plus filters.
export const ExplorerTab = () => {
  const [search, setSearch] = useState<Search>({});
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [selectedLine, setSelectedLine] = useState<SearchLine | null>(null);

  const { data, error, isLoading } = useDb(
    () => ask("searchLines", search),
    [JSON.stringify(search)],
  );

  const lines = data?.rows ?? [];
  const visibleLines = bucket ? lines.filter((line) => line.bucket === bucket) : lines;

  const runSearch = (next: Search) => {
    setSearch(next);
    setBucket(null);
    setSelectedLine(null);
  };

  return (
    <div className="stack">
      <SampleHeader />
      <SearchForm onSearch={runSearch} />
      <ErrorBox error={error} />

      {data && !isLoading && (
        <>
          <p className="muted">Notas no recorte: {data.base.receipts} · Com itens correspondentes: {new Set(lines.map(line => line.accessKey)).size}{excludedReceiptsLabel(data.base.noItemsExcluded)}</p>
          <BucketCards lines={lines} selected={bucket} onSelect={setBucket} />
          <p className="muted">Clique numa linha para ver a nota inteira.</p>
          {visibleLines.length > 0 && <Breakdowns lines={visibleLines} />}

          <div className={selectedLine ? "explorer-split" : "stack"}>
            <section className="panel scroll">
              <LinesTable lines={visibleLines} selected={selectedLine} onSelect={setSelectedLine} />
            </section>

            {selectedLine && (
              <Basket accessKey={selectedLine.accessKey} lineNo={selectedLine.lineNo} />
            )}
          </div>
        </>
      )}
    </div>
  );
};
