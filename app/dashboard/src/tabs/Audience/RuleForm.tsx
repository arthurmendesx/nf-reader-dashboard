import { type FormEvent, useState } from "react";

import {
  type AudienceRule,
  type FilterOption,
  PERIODS,
  PROFILE_FIELDS,
  toDaysAgo,
} from "./config";

// Uncontrolled form, except for the category: it narrows the subcategories and brands offered.
export const RuleForm = ({
  options,
  onSubmit,
}: {
  options: FilterOption[];
  onSubmit: (rule: AudienceRule) => void;
}) => {
  const [groupKey, setGroupKey] = useState("");

  const optionsOf = (kind: FilterOption["kind"]) =>
    options.filter((option) => option.kind === kind);

  const inCategory = ({ categoryKeys }: FilterOption) =>
    !groupKey || categoryKeys.includes(groupKey);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const { days, ...rule } = Object.fromEntries(
      [...new FormData(event.currentTarget)]
        .map(([name, value]) => [name, String(value).trim()])
        .filter(([, value]) => value),
    );

    onSubmit({ ...rule, ...(days && { from: toDaysAgo(Number(days)) }) });
  };

  return (
    <form className="stack" onSubmit={submit}>
      <div className="toolbar">
        <strong>Comprou</strong>
        <label>
          Categoria
          <select
            name="groupKey"
            value={groupKey}
            onChange={(event) => setGroupKey(event.target.value)}
          >
            <option value="">todas</option>
            {optionsOf("category").map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Subcategoria
          <select key={groupKey} name="subcategory" disabled={!groupKey}>
            <option value="">{groupKey ? "todas" : "escolha a categoria"}</option>
            {optionsOf("subcategory")
              .filter(inCategory)
              .map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <label>
          Marca
          <input name="brand" list="audience-brands" placeholder="todas" autoComplete="off" />
        </label>
        <datalist id="audience-brands">
          {optionsOf("brand")
            .filter(inCategory)
            .map(({ value, label }) => (
              <option key={value} value={label} />
            ))}
        </datalist>
        <label>
          Período
          <select name="days">
            <option value="">todo o período</option>
            {PERIODS.map(({ days, label }) => (
              <option key={days} value={days}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="toolbar">
        <strong>Perfil</strong>
        {PROFILE_FIELDS.map(({ kind, label }) => (
          <label key={kind}>
            {label}
            <select name={kind}>
              <option value="">todos</option>
              {optionsOf(kind).map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="submit">Montar público</button>
      </div>
    </form>
  );
};
