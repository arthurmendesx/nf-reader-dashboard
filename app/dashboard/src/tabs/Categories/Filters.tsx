import type { FormEvent } from "react";

import { type FilterOption, query } from "../../analytics";
import { useDb } from "../../useDb";

import type { CategoryFilters } from "./config";

// Store and date filters only: they define R, the base of every share on the screen.
export const Filters = ({ onChange }: { onChange: (filters: CategoryFilters) => void }) => {
  const { data } = useDb(() => query<FilterOption>("explorer-options"), []);

  const ufs = (data?.rows ?? []).filter(({ kind }) => kind === "uf");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    const values = Object.fromEntries(new FormData(event.currentTarget)) as CategoryFilters;

    onChange(Object.fromEntries(Object.entries(values).filter(([, value]) => value)));
  };

  return (
    <form className="toolbar" onChange={submit}>
      <label>
        UF da loja
        <select name="uf">
          <option value="">todas</option>
          {ufs.map(({ value, lines }) => (
            <option key={value} value={value}>
              {value} ({lines})
            </option>
          ))}
        </select>
      </label>
      <label>
        de
        <input type="date" name="from" />
      </label>
      <label>
        até
        <input type="date" name="to" />
      </label>
    </form>
  );
};
