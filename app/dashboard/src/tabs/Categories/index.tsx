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

  const { data, error } = useDb(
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
      <Filters onChange={setFilters} />
      <ErrorBox error={error} />

      {base && (
        <>
          <p className="muted">
            Base: {base.base_receipts} notas · {base.base_lines} linhas ·{" "}
            {money(base.base_spend)} valor bruto das linhas. Clique num segmento para ver as
            categorias.
          </p>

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

      {data && !base && <p className="muted">Nenhuma nota nesse filtro.</p>}
    </div>
  );
};
