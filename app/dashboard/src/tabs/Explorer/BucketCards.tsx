import { money, sum } from "../../api";
import { type Bucket, type SearchLine, countDistinct } from "../../analytics";

import { BUCKETS } from "./config";

// One card per bucket, each with its own base: lines, receipts, stores and gross value.
// Gross, because a receipt-level discount cannot be assigned to any line.
export const BucketCards = ({
  lines,
  selected,
  onSelect,
}: {
  lines: SearchLine[];
  selected: Bucket | null;
  onSelect: (bucket: Bucket | null) => void;
}) => {
  const buckets = (Object.keys(BUCKETS) as Bucket[]).filter((bucket) =>
    lines.some((line) => line.bucket === bucket),
  );

  if (!buckets.length) return <p className="muted">Nenhuma linha encontrada.</p>;

  return (
    <div className="bucket-cards">
      {buckets.map((bucket) => {
        const bucketLines = lines.filter((line) => line.bucket === bucket);
        const { label, hint, className } = BUCKETS[bucket];

        return (
          <button
            key={bucket}
            className={`bucket-card ${selected === bucket ? "selected" : ""}`}
            onClick={() => onSelect(selected === bucket ? null : bucket)}
          >
            <span className={`badge ${className}`}>{label}</span>
            <strong>{bucketLines.length} linhas</strong>
            <span>
              em {countDistinct(bucketLines, ({ access_key }) => access_key)} notas ·{" "}
              {countDistinct(bucketLines, ({ issuer_cnpj }) => issuer_cnpj)} lojas ·{" "}
              {countDistinct(bucketLines, ({ store_uf }) => store_uf)} UFs
            </span>
            <span>{money(sum(bucketLines, ({ line_total }) => line_total ?? 0))} valor bruto das linhas</span>
            <span className="muted">{hint}</span>
          </button>
        );
      })}
    </div>
  );
};
