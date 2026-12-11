import { useState } from "react";

import { money } from "../../api";
import { ask, excludedReceiptsLabel } from "../../analytics";
import { ErrorBox } from "../../components";
import { SampleHeader } from "../../SampleHeader";
import { useDb } from "../../useDb";

import { CategoryTable } from "./CategoryTable";
import { Filters } from "./Filters";
import { OpenLabels } from "./OpenLabels";
import { SegmentCharts } from "./SegmentCharts";
import { type CategoryFilters, toSegmentName } from "./config";

// Which categories show up in the receipts and where the money goes, segment -> category.
export const CategoriesTab = () => {
  const [filters, setFilters] = useState<CategoryFilters>({});
  return <div className="stack">
    <SampleHeader />
    <section className="panel filter-panel"><h2>Recorte da análise</h2><Filters onChange={setFilters} /></section>
    <Results key={JSON.stringify(filters)} filters={filters} />
  </div>;
};

const Results = ({ filters }: { filters: CategoryFilters }) => {
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);

  const { data, error, isLoading } = useDb(
    () => ask("categories", filters),
    [JSON.stringify(filters)],
  );

  const rows = data?.rows ?? [];
  const segments = rows.filter(({ level }) => level === "segment");
  const categories = rows.filter(({ level }) => level === "category");

  const segment =
    segments.find((row) => toSegmentName(row) === selectedSegment) ??
    segments[0];
  const base = data?.base;

  return (
    <div className="stack">
      {isLoading && <p role="status">Carregando categorias…</p>}
      <ErrorBox error={error} />

      {base && segment && (
        <>
          <p className="muted">
            Base: {base.buyers} compradores · {base.receipts} notas{excludedReceiptsLabel(base.noItemsExcluded)} · {base.lines} linhas ·{" "}
            {money(base.spend)} valor bruto das linhas. Clique num segmento para
            ver as categorias.
          </p>

          <label className="segment-picker">Segmento em detalhe
            <select value={toSegmentName(segment)} onChange={(event) => setSelectedSegment(event.target.value)}>
              {segments.map((row) => <option key={row.groupKey}>{toSegmentName(row)}</option>)}
            </select>
          </label>
          <SegmentCharts
            base={base}
            segments={segments}
            selected={toSegmentName(segment)}
            onSelect={setSelectedSegment}
          />
          <OpenLabels categories={categories} />
          <CategoryTable key={segment.groupKey} filters={filters}
            base={base}
            segment={segment}
            categories={categories.filter(
              (row) => row.segment === segment.segment,
            )}
          />
        </>
      )}

      {data && !segment && <p className="muted">Nenhuma nota nesse filtro{excludedReceiptsLabel(data.base.noItemsExcluded)}.</p>}
    </div>
  );
};
