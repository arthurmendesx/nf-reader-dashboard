import type { CategoryRow } from "../../analytics";

import { UNCLASSIFIED } from "./config";

// Lines the category map does not settle yet stay in the totals, and are counted here.
export const OpenLabels = ({ categories }: { categories: CategoryRow[] }) => {
  const open = categories.filter(({ open_lines }) => open_lines > 0);

  if (!open.length) return null;

  return (
    <div className="notice">
      Fora do mapa revisado:{" "}
      {open
        .map(
          ({ segment, category, open_lines, receipts }) =>
            `${category ?? UNCLASSIFIED}${segment ? ` (${segment})` : ""}: ${open_lines} linhas em ${receipts} notas`,
        )
        .join(" · ")}
      . Elas continuam nos totais, com o rótulo original.
    </div>
  );
};
