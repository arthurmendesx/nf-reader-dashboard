import type { FormEvent } from "react";

import { ask } from "../../analytics";
import { ErrorBox } from "../../components";
import { useDb } from "../../useDb";

import { FILTERS, type Search } from "./config";

// Uncontrolled form: the search runs on submit, and a filter change submits right away.
export const SearchForm = ({ onSearch }: { onSearch: (search: Search) => void }) => {
  const { data, error } = useDb(async () => {
    const [filters, categories] = await Promise.all([ask("filterOptions", {}), ask("categories", {})]);
    return [
      ...filters.rows.filter(row => row.kind === "brand" || row.kind === "storeUf"),
      ...categories.rows.filter(row => row.level === "category" || row.segment !== null).map(row => ({
        kind: row.level === "category" ? "groupKey" : "segment",
        value: row.level === "category" ? row.groupKey : row.segment!,
        label: (row.level === "category" ? row.category : row.segment) ?? "Sem classificação",
        receipts: row.receipts,
      })),
    ];
  }, []);
  const options = data ?? [];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const values = Object.fromEntries(new FormData(event.currentTarget)) as Search;

    onSearch(Object.fromEntries(Object.entries(values).filter(([, value]) => value)));
  };

  const submitForm = (form: HTMLFormElement | null) => form?.requestSubmit();

  return (
    <form className="toolbar explorer-form" onSubmit={submit}>
      <ErrorBox error={error} />
      <input
        name="q"
        className="search"
        placeholder="marca, produto ou EAN: del valle, red bull, 7894900087123"
      />
      <button type="submit">Buscar</button>

      {FILTERS.map(({ kind, label }) => (
        <label key={kind}>
          {label}
          <select name={kind} onChange={(event) => submitForm(event.currentTarget.form)}>
            <option value="">todas</option>
            {options
              .filter((option) => option.kind === kind)
              .map(({ value, label, receipts }) => (
                <option key={value} value={value}>
                  {label} ({receipts})
                </option>
              ))}
          </select>
        </label>
      ))}

      <label>
        de
        <input type="date" name="from" onChange={(event) => submitForm(event.currentTarget.form)} />
      </label>
      <label>
        até
        <input type="date" name="to" onChange={(event) => submitForm(event.currentTarget.form)} />
      </label>
    </form>
  );
};
