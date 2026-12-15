import { useState } from "react";

import { ask, percent } from "../../analytics";
import { ErrorBox, Pager } from "../../components";
import { useDb } from "../../useDb";

import { ExportButton } from "./ExportButton";
import { MembersTable } from "./MembersTable";
import { RuleForm } from "./RuleForm";
import { type AudienceRule, PAGE_SIZE, toAudienceName } from "./config";

// Who to target: a purchase rule plus a profile, answered with the panelists who meet it.
export const AudienceTab = () => {
  const [rule, setRule] = useState<AudienceRule>({});
  const [offset, setOffset] = useState(0);

  const params = { ...rule, offset, limit: PAGE_SIZE };

  const filters = useDb(() => ask("filterOptions", {}), []);

  // The answer keeps the params it was asked with, so the name on screen matches the list.
  const { data, error, isLoading } = useDb(
    async () => ({ shown: params, ...(await ask("brief", params)) }),
    [JSON.stringify(params)],
  );

  const options = filters.data?.rows ?? [];

  const applyRule = (next: AudienceRule) => {
    setRule(next);
    setOffset(0);
  };

  return (
    <div className="stack">
      <section className="panel filter-panel">
        <h2>Regra do público</h2>
        <RuleForm options={options} onSubmit={applyRule} />
      </section>

      <ErrorBox error={error ?? filters.error} />
      {isLoading && <p role="status" className="muted">Carregando…</p>}

      {data && (
        <section
          className={isLoading ? "panel stack is-loading" : "panel stack"}
          aria-busy={isLoading}
        >
          <div className="toolbar">
            <h3>{toAudienceName(data.shown, options)}</h3>
            <ExportButton panelistIds={data.panelistIds} />
          </div>
          <p className="muted">
            {data.matching.buyers} de {data.base.buyers} painelistas com notas nesse perfil e
            período ({percent(data.matching.buyers, data.base.buyers)}) · notas que atendem:{" "}
            {data.matching.receipts}
            {data.base.profiles.mock > 0 && " · perfis simulados"}
          </p>
          <p className="muted">
            Só enxergamos as notas enviadas: quem está na lista comprou; quem não está pode ter
            comprado sem enviar a nota.
          </p>

          {data.rows.length > 0 ? (
            <MembersTable members={data.rows} />
          ) : (
            <p>Nenhum painelista atende a essa regra.</p>
          )}
          <Pager
            offset={data.shown.offset}
            pageSize={PAGE_SIZE}
            total={data.matching.buyers}
            unit="painelistas"
            isDisabled={isLoading}
            onChange={setOffset}
          />
        </section>
      )}
    </div>
  );
};
