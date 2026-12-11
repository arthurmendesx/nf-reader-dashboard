import type { FormEvent } from "react";

import { ask } from "../../analytics";
import { ErrorBox } from "../../components";
import { useDb } from "../../useDb";

import type { CategoryFilters } from "./config";

const fields = [
  ["selGroup", "SEL"], ["region", "Região de residência"], ["residenceUf", "UF de residência"],
  ["ageBand", "Faixa etária"], ["gender", "Gênero"], ["storeUf", "UF da loja"],
] as const;
export const Filters = ({
  onChange,
}: {
  onChange: (filters: CategoryFilters) => void;
}) => {
  const { data, error } = useDb(() => ask("filterOptions", {}), []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as CategoryFilters;

    onChange(
      Object.fromEntries(Object.entries(values).filter(([, value]) => value)),
    );
  };

  return (
    <form className="toolbar" onSubmit={submit}>
      <ErrorBox error={error} />
      {fields.map(([kind, title]) => <label key={kind}>
        {title}
        <select name={kind}>
          <option value="">Todos</option>
          {data?.rows.filter(row => row.kind === kind).map(row =>
            <option key={row.value} value={row.value}>{row.label}</option>
          )}
        </select>
      </label>)}
      <label>
        de
        <input type="date" name="from" />
      </label>
      <label>
        até
        <input type="date" name="to" />
      </label>
      <button type="submit">Aplicar filtros</button>
    </form>
  );
};
