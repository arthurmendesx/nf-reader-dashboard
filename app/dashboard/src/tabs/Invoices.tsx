import { useState } from "react";

import { api, money, sum, time } from "../api";
import { ErrorBox, RouteInfo } from "../components";
import { useDb } from "../useDb";
import { ItemTable } from "./Items";

// GET /invoices?limit=[&panelistId=] (TypeIndex, or Index1 byPanelist) and
// GET /invoices/:accessKey/items.
export const InvoicesTab = () => {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [panelistId, setPanelistId] = useState("");

  const { data, error } = useDb(() => api.invoices(50, panelistId), [panelistId]);

  return (
    <div className="split">
      <section className="panel list">
        <div className="toolbar">
          <input
            inputMode="numeric"
            placeholder="painelista (opcional)"
            value={panelistId}
            onChange={(event) => setPanelistId(event.target.value.trim())}
          />
        </div>

        <RouteInfo result={data} />
        <ErrorBox error={error} />

        {(data?.items ?? []).map((invoice) => (
          <button
            key={invoice.accessKey}
            className={`row ${invoice.accessKey === selectedKey ? "selected" : ""}`}
            onClick={() => setSelectedKey(invoice.accessKey)}
          >
            <span className="row-main">
              <code>{invoice.accessKey}</code>
              <span className="muted">
                painelista {invoice.panelistId} · {time(invoice.redeemedAt)}
              </span>
            </span>
          </button>
        ))}
      </section>

      <section className="panel">
        {selectedKey ? (
          <InvoiceItems accessKey={selectedKey} />
        ) : (
          <p className="muted">Selecione uma nota.</p>
        )}
      </section>
    </div>
  );
};

const InvoiceItems = ({ accessKey }: { accessKey: string }) => {
  const { data, error } = useDb(() => api.invoiceItems(accessKey), [accessKey]);

  const items = data?.items ?? [];

  return (
    <div className="stack">
      <RouteInfo result={data} />
      <ErrorBox error={error} />
      {data && (
        <>
          <h3>
            {items.length} itens · {money(sum(items, ({ total }) => total))}
          </h3>
          <ItemTable items={items} />
        </>
      )}
    </div>
  );
};
