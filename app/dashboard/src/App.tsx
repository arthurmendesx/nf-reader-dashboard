import { useState } from "react";

import "./shell.css";
import { AudienceTab } from "./tabs/Audience";
import { CatalogTab } from "./tabs/Catalog";
import { CategoriesTab } from "./tabs/Categories";
import { ExplorerTab } from "./tabs/Explorer";
import { InvoicesTab } from "./tabs/Invoices";
import { ItemsTab } from "./tabs/Items";
import { SubmissionsTab } from "./tabs/Submissions";

const TABS = {
  explorer: { label: "Explorador", Component: ExplorerTab },
  categories: { label: "Categorias", Component: CategoriesTab },
  audience: { label: "Público", Component: AudienceTab },
  submissions: { label: "Envios", Component: SubmissionsTab },
  items: { label: "Itens comprados", Component: ItemsTab },
  products: { label: "Catálogo", Component: CatalogTab },
  invoices: { label: "Notas resgatadas", Component: InvoicesTab },
};

type TabKey = keyof typeof TABS;

const NAVIGATION: { title: string; tabs: TabKey[] }[] = [
  { title: "Análise de compras", tabs: ["categories", "explorer", "audience"] },
  { title: "Operação", tabs: ["submissions", "items", "products", "invoices"] },
];

export const App = () => {
  const [tab, setTab] = useState<TabKey>("categories");
  const { Component, label } = TABS[tab];

  return (
    <div className="workspace-shell">
      <aside className="workspace-nav">
        <div className="wordmark"><span aria-hidden="true">NF</span> Camera</div>
        <nav aria-label="Navegação principal">
          {NAVIGATION.map((group) => (
            <section key={group.title}>
              <h2>{group.title}</h2>
              {group.tabs.map((key) => (
                <button key={key} aria-current={tab === key ? "page" : undefined}
                  onClick={() => setTab(key)}>
                  {TABS[key].label}
                </button>
              ))}
            </section>
          ))}
        </nav>
      </aside>
      <div className="workspace-page">
        <header className="page-heading">
          <h1>{label}</h1>
          {tab === "categories" && <p>Explore a presença dos segmentos nas notas e sua participação no valor bruto das compras.</p>}
        </header>
        <Component />
      </div>
    </div>
  );
};
