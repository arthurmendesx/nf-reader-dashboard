import type { FormEvent } from "react";

import { NO_CATEGORY, type Catalog, type Search } from "./config";

// Uncontrolled form: the search runs on submit, and a category or review change submits
// right away. The category options come from the last answer, with their product counts.
export const SearchForm = ({
  categories,
  onSearch,
}: {
  categories: Catalog["byCategory"];
  onSearch: (search: Search) => void;
}) => {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const q = String(form.get("q") ?? "").trim();
    const groupKey = String(form.get("groupKey") ?? "");

    onSearch({
      q: q || undefined,
      groupKey: groupKey || undefined,
      needsReview: form.get("needsReview") === "on",
    });
  };

  const submitForm = (form: HTMLFormElement | null) => form?.requestSubmit();

  return (
    <form className="toolbar explorer-form" onSubmit={submit}>
      <input
        name="q"
        className="search"
        placeholder="descrição, marca ou subcategoria: xampu, ype, colas"
      />
      <button type="submit">Buscar</button>

      <label>
        Categoria
        <select name="groupKey" onChange={(event) => submitForm(event.currentTarget.form)}>
          <option value="">todas</option>
          {categories
            .filter(({ groupKey }) => groupKey)
            .map(({ groupKey, label, products }) => (
              <option key={groupKey} value={groupKey!}>
                {label ?? NO_CATEGORY} ({products})
              </option>
            ))}
        </select>
      </label>

      <label className="toggle">
        <input
          type="checkbox"
          name="needsReview"
          onChange={(event) => submitForm(event.currentTarget.form)}
        />
        só os que precisam de revisão
      </label>
    </form>
  );
};
