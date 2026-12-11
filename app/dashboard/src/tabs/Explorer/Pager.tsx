// Previous / next over the lines of the chosen bucket; the totals above never change by page.
export const Pager = ({
  offset,
  pageSize,
  total,
  isDisabled,
  onChange,
}: {
  offset: number;
  pageSize: number;
  total: number;
  isDisabled: boolean;
  onChange: (offset: number) => void;
}) => {
  if (total <= pageSize) return null;

  const last = Math.min(offset + pageSize, total);

  return (
    <nav className="toolbar" aria-label="Páginas de linhas">
      <button disabled={isDisabled || offset === 0} onClick={() => onChange(offset - pageSize)}>
        ← Anteriores
      </button>
      <span className="muted">
        Linhas {offset + 1}–{last} de {total}
      </span>
      <button disabled={isDisabled || last >= total} onClick={() => onChange(offset + pageSize)}>
        Próximas →
      </button>
    </nav>
  );
};
