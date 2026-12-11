import { type Sample, date, query } from "./analytics";
import { ErrorBox } from "./components";
import { useDb } from "./useDb";

// What the whole snapshot covers. Every analytics screen shows it, so no number on the
// page can be read without its base.
export const SampleHeader = () => {
  const { data, error } = useDb(() => query<Sample>("sample"), []);

  const sample = data?.rows[0];

  if (error) return <ErrorBox error={error} />;

  if (!sample) return null;

  const facts = [
    [sample.receipts, "notas reais"],
    [sample.ai_receipts, "lidas por IA"],
    [sample.lines, "linhas de item"],
    [sample.stores, "lojas"],
    [sample.states, "UFs de compra"],
    [sample.panelists, "painelistas (simulado)"],
    [`${sample.pct_with_brand}%`, "com marca"],
    [`${sample.pct_with_ean}%`, "com EAN"],
  ];

  return (
    <div className="sample">
      {facts.map(([value, label]) => (
        <span key={label} className="count">
          <strong>{value}</strong> {label}
        </span>
      ))}
      <span className="muted">
        emitidas de {date(sample.first_issued_on)} a {date(sample.last_issued_on)}
      </span>
    </div>
  );
};
