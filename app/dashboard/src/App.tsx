import { useState } from "react";

import { API_URL } from "./api";
import { CategoriesTab } from "./tabs/Categories";
import { ExplorerTab } from "./tabs/Explorer";
import { InvoicesTab } from "./tabs/Invoices";
import { ItemsTab } from "./tabs/Items";
import { ProductsTab } from "./tabs/Products";
import { SubmissionsTab } from "./tabs/Submissions";

const TABS = {
  explorer: { label: "Explorador", Component: ExplorerTab },
  categories: { label: "Categorias", Component: CategoriesTab },
  submissions: { label: "Envios", Component: SubmissionsTab },
  items: { label: "Itens comprados", Component: ItemsTab },
  products: { label: "Catálogo", Component: ProductsTab },
  invoices: { label: "Notas resgatadas", Component: InvoicesTab },
};

type TabKey = keyof typeof TABS;

export const App = () => {
  const [tab, setTab] = useState<TabKey>("explorer");

  const { Component } = TABS[tab];

  return (
    <div className="layout">
      <header>
        <h1>NF Camera</h1>
        <span className="muted">{API_URL}</span>
      </header>

      <nav className="tabs">
        {Object.entries(TABS).map(([key, { label }]) => (
          <button
            key={key}
            className={key === tab ? "active" : ""}
            onClick={() => setTab(key as TabKey)}
          >
            {label}
          </button>
        ))}
      </nav>

      <Component />
    </div>
  );
};
