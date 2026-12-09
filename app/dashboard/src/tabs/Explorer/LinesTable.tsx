import type { Line, SearchLine } from "../../analytics";

import { BUCKETS, COLUMNS } from "./config";

// Every found line; clicking one opens its whole receipt.
export const LinesTable = ({
  lines,
  selected,
  onSelect,
}: {
  lines: SearchLine[];
  selected: Pick<Line, "access_key" | "line_no"> | null;
  onSelect: (line: SearchLine) => void;
}) => (
  <table className="lines">
    <thead>
      <tr>
        <th />
        {COLUMNS.map(({ label, isNumber }) => (
          <th key={label} className={isNumber ? "num" : ""}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {lines.map((line) => {
        const isSelected =
          selected?.access_key === line.access_key && selected.line_no === line.line_no;

        return (
          <tr
            key={`${line.access_key}-${line.line_no}`}
            className={isSelected ? "selected" : ""}
            onClick={() => onSelect(line)}
          >
            <td>
              <span
                className={`dot ${BUCKETS[line.bucket].className}`}
                title={BUCKETS[line.bucket].label}
              />
            </td>
            {COLUMNS.map(({ label, value, isNumber }) => (
              <td key={label} className={isNumber ? "num" : ""}>
                {value(line)}
              </td>
            ))}
          </tr>
        );
      })}
    </tbody>
  </table>
);
