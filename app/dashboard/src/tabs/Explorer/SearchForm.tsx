import type { FormEvent } from "react";

import { type FilterOption, query } from "../../analytics";
import { useDb } from "../../useDb";

import { FILTERS, type Search } from "./config";

// Uncontrolled form: the search runs on submit, and a filter change submits right away.
export const SearchForm = ({ onSearch }: { onSearch: (search: Search) => void }) => {
  const { data } = useDb(() => query<FilterOption>("explorer-options"), []);

  const options = data?.rows ?? [];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const values = Object.fromEntries(new FormData(event.currentTarget)) as Search;

    onSearch(Object.fromEntries(Object.entries(values).filter(([, value]) => value)));
  };

  const submitForm = (form: HTMLFormElement | null) => form?.requestSubmit();

  return (
    <form className="toolbar explorer-form" onSubmit={submit}>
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
              .map(({ value, lines }) => (
                <option key={value} value={value}>
                  {value} ({lines})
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
