import { money, sum } from "../../api";
import { ask, date } from "../../analytics";
import { ErrorBox } from "../../components";
import { useDb } from "../../useDb";

// The whole receipt around a found item: what else went into the same basket.
export const Basket = ({ accessKey, lineNo }: { accessKey: string; lineNo: number }) => {
  const { data, error } = useDb(() => ask("receiptBasket", { accessKey }), [accessKey]);

  const receipt = data?.receipt;
  const lines = data?.rows ?? [];

  return (
    <section className="panel stack">
      <ErrorBox error={error} />

      {receipt && (
        <>
          <h3>
            {receipt.issuerName} ·{" "}
            {[receipt.storeCity, receipt.storeUf].filter(Boolean).join(" · ")}
          </h3>
          {receipt.source === "ai" && (
            <p className="muted">
              sem resposta da SEFAZ: itens transcritos da foto por IA · confiança{" "}
              {receipt.aiConfidence ?? "—"}
            </p>
          )}
          <p className="muted">
            {date(receipt.issuedOn)} · {lines.length} linhas · {money(receipt.receiptPaid)} pago (
            {money(sum(lines, ({ lineTotal }) => lineTotal ?? 0))} bruto nas linhas) · painelista{" "}
            {receipt.panelistId}
            {receipt.profile?.mock !== false && " (simulado)"} · <code>{accessKey}</code>
          </p>

          <table className="lines">
            <tbody>
              {lines.map((line) => (
                <tr key={line.lineNo} className={line.lineNo === lineNo ? "selected" : ""}>
                  <td>{line.description}</td>
                  <td className="muted">{line.brand ?? "—"}</td>
                  <td className="muted">
                    {line.category}
                    {line.subcategory &&
                      line.subcategory.toLowerCase() !== line.category?.toLowerCase() &&
                      ` › ${line.subcategory}`}
                  </td>
                  <td className="num">{money(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
};
