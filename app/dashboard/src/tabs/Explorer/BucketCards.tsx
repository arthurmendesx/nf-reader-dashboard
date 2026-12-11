import { money } from "../../api";
import type { Bucket, QueryResponse } from "../../analytics";

import { BUCKETS } from "./config";

type BucketTotals = QueryResponse<"searchLines">["buckets"];

// One card per bucket, each with its own base: lines, receipts, stores and gross value.
// Gross, because a receipt-level discount cannot be assigned to any line. The API counts
// every match, not only the lines of the current page.
export const BucketCards = ({
  buckets,
  selected,
  isDisabled,
  onSelect,
}: {
  buckets: BucketTotals;
  selected: Bucket | null;
  isDisabled: boolean;
  onSelect: (bucket: Bucket | null) => void;
}) => {
  if (!buckets.length) return <p className="muted">Nenhuma linha encontrada.</p>;

  return (
    <div className="bucket-cards">
      {buckets.map(({ bucket, lines, receipts, stores, ufs, spend }) => {
        const { label, hint, className } = BUCKETS[bucket];

        return (
          <button
            key={bucket}
            className={`bucket-card ${selected === bucket ? "selected" : ""}`}
            disabled={isDisabled}
            onClick={() => onSelect(selected === bucket ? null : bucket)}
          >
            <span className={`badge ${className}`}>{label}</span>
            <strong>{lines} linhas</strong>
            <span>
              em {receipts} notas · {stores} lojas · {ufs} UFs
            </span>
            <span>{money(spend)} valor bruto das linhas</span>
            <span className="muted">{hint}</span>
          </button>
        );
      })}
    </div>
  );
};
