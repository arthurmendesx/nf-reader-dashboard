import { useState } from "react";

import { api, money, sum, time } from "../api";
import { ErrorBox, RouteInfo } from "../components";
import { useDb } from "../useDb";
import { ItemTable } from "./Items";

// Waits for GET /invoices?limit= and GET /invoices/:accessKey/items.
export const InvoicesTab = () => {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const { data, error } = useDb(() => api.invoices(), []);

  return (
    <div className="split">
      <section className="panel list">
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
