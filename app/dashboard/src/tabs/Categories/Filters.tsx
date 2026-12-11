import type { FormEvent } from "react";

import { ask } from "../../analytics";
import { useDb } from "../../useDb";

import type { CategoryFilters } from "./config";

// Store and date filters only: they define R, the base of every share on the screen.
export const Filters = ({
  onChange,
}: {
  onChange: (filters: CategoryFilters) => void;
}) => {
  const { data } = useDb(() => ask("filterOptions", {}), []);

  const ufs = (data?.rows ?? []).filter(({ kind }) => kind === "storeUf");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as CategoryFilters;

    onChange(
      Object.fromEntries(Object.entries(values).filter(([, value]) => value)),
    );
  };

  return (
    <form className="toolbar" onChange={submit}>
      <label>
        UF da loja
        <select name="storeUf">
          <option value="">todas</option>
          {ufs.map(({ value, label, receipts }) => (
            <option key={value} value={value}>
              {label} ({receipts} notas)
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
