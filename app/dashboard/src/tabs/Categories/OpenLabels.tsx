import { type CategoryRow, UNCLASSIFIED } from "./config";

// Lines the category map does not settle yet stay in the totals, and are counted here.
export const OpenLabels = ({ categories }: { categories: CategoryRow[] }) => {
  const open = categories.filter(({ openLines }) => openLines > 0);

  if (!open.length) return null;

  return (
    <div className="notice">
      Fora do mapa revisado:{" "}
      {open
        .map(
          ({ segment, category, openLines, openReceipts }) =>
            `${category ?? UNCLASSIFIED}${segment ? ` (${segment})` : ""}: ${openLines} linhas em ${openReceipts} notas`,
        )
        .join(" · ")}
      . Elas continuam nos totais, com o rótulo original.
    </div>
  );
};
