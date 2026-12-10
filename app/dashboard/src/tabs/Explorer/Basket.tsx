import { money, sum } from "../../api";
import { type BasketLine, date, query } from "../../analytics";
import { ErrorBox } from "../../components";
import { useDb } from "../../useDb";

// The whole receipt around a found item: what else went into the same basket.
export const Basket = ({ accessKey, lineNo }: { accessKey: string; lineNo: number }) => {
  const { data, error } = useDb(
    () => query<BasketLine>("receipt-basket", { accessKey }),
    [accessKey],
  );

  const lines = data?.rows ?? [];
  const [first] = lines;

  return (
    <section className="panel stack">
      <ErrorBox error={error} />

      {first && (
        <>
          <h3>
            {first.issuer_name} · {[first.store_city, first.store_uf].filter(Boolean).join(" · ")}
          </h3>
          {first.source === "ai" && (
            <p className="muted">
              sem resposta da SEFAZ: itens transcritos da foto por IA · confiança{" "}
              {first.ai_confidence ?? "—"}
            </p>
          )}
          {first.city_source && (
            <p className="muted">
              cidade {first.city_source === "registry" ? "do cadastro do CNPJ" : "informada na nota"}
            </p>
          )}
          <p className="muted">
            {date(first.issued_on)} · {lines.length} linhas ·{" "}
            {money(first.receipt_paid)} pago (
            {money(sum(lines, ({ line_total }) => line_total ?? 0))} bruto nas linhas) · painelista{" "}
            {first.panelist_id} (simulado) · <code>{accessKey}</code>
          </p>

          <table className="lines">
            <tbody>
              {lines.map((line) => (
                <tr key={line.line_no} className={line.line_no === lineNo ? "selected" : ""}>
                  <td>{line.description}</td>
                  <td className="muted">{line.brand ?? "—"}</td>
                  <td className="muted">{line.category}</td>
                  <td className="num">{money(line.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
};
