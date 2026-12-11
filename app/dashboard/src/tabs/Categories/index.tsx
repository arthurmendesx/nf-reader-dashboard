import { useState } from "react";

import { money } from "../../api";
import { type CategoryRow, query } from "../../analytics";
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
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);

  const { data, error, isLoading } = useDb(
    () => query<CategoryRow>("categories", filters),
    [JSON.stringify(filters)],
  );

  const rows = data?.rows ?? [];
  const segments = rows.filter(({ level }) => level === "segment");
  const categories = rows.filter(({ level }) => level === "category");

  const segment = segments.find((row) => toSegmentName(row) === selectedSegment) ?? segments[0];
  const base = segments[0];

  return (
    <div className="stack">
      <SampleHeader />
      <section className="panel filter-panel">
        <h2>Recorte da análise</h2>
        <Filters onChange={setFilters} />
      </section>
      <ErrorBox error={error} />

      {isLoading && <p role="status">Carregando categorias…</p>}
      {!isLoading && !error && base && (
        <>
          <p className="muted">
            Base: {base.base_receipts} notas · {base.base_lines} linhas ·{" "}
            {money(base.base_spend)} valor bruto das linhas. Clique num segmento para ver as
            categorias.
          </p>

          <label className="segment-picker">Segmento em detalhe
            <select value={toSegmentName(segment)} onChange={(event) => setSelectedSegment(event.target.value)}>
              {segments.map((row) => <option key={toSegmentName(row)}>{toSegmentName(row)}</option>)}
            </select>
          </label>
          <SegmentCharts
            segments={segments}
            selected={toSegmentName(segment)}
            onSelect={setSelectedSegment}
          />
          <OpenLabels categories={categories} />
          <CategoryTable
            segment={segment}
            categories={categories.filter((row) => row.segment === segment.segment)}
          />
        </>
      )}

      {data && !isLoading && !error && !base && <p className="muted">Nenhuma linha de categoria para o recorte selecionado.</p>}
    </div>
  );
};
