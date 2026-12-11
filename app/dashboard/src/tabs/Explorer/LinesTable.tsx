import type { SearchLine } from "../../analytics";

import { BUCKETS, COLUMNS } from "./config";

// Every found line; clicking one opens its whole receipt.
export const LinesTable = ({
  lines,
  selected,
  onSelect,
}: {
  lines: SearchLine[];
  selected: Pick<SearchLine, "accessKey" | "lineNo"> | null;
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
          selected?.accessKey === line.accessKey && selected.lineNo === line.lineNo;

        return (
          <tr
            key={`${line.accessKey}-${line.lineNo}`}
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
