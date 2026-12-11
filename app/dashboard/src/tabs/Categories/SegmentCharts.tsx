import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  type LabelProps,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import { type Base, type CategoryRow, METRICS, toSegmentName } from "./config";

// Recharts wraps a label to the bar's width; this one stays on a single line after the bar.
const BarLabel = ({ x, y, width, height, value }: LabelProps) => (
  <text
    x={Number(x) + Number(width) + 6}
    y={Number(y) + Number(height) / 2}
    dominantBaseline="middle"
    fontSize={12}
    fill="currentColor"
  >
    {value}
  </text>
);

// One chart per metric, one bar per segment. Clicking a bar opens its categories.
export const SegmentCharts = ({
  base,
  segments,
  selected,
  onSelect,
}: {
  base: Base;
  segments: CategoryRow[];
  selected: string;
  onSelect: (segmentName: string) => void;
}) => (
  <div className="breakdowns">
    {METRICS.map(({ key, title, hint, share, label }) => {
      const data = segments.map((row) => ({
        name: toSegmentName(row),
        share: share(row, base),
        label: label(row, base),
      }));

      return (
        <section key={key} className="panel chart">
          <h3>{title} por segmento</h3>
          <p className="muted">{hint(base)}</p>
          <div className="chart-viewport"><ResponsiveContainer width="100%" height={36 + data.length * 30}>
            <BarChart
              data={data}
              layout="vertical"
              margin={{ left: 8, right: 170 }}
            >
              <XAxis type="number" domain={[0, 1]} hide />
              <YAxis
                type="category"
                dataKey="name"
                width={110}
                tick={{ fontSize: 12 }}
              />
              <Bar
                dataKey="share"
                radius={[0, 4, 4, 0]}
                cursor="pointer"
                onClick={({ name }) => onSelect(name)}
              >
                <LabelList dataKey="label" content={BarLabel} />
                {data.map(({ name }) => (
                  <Cell
                    key={name}
                    fill="currentColor"
                    fillOpacity={name === selected ? 1 : 0.4}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer></div>
        </section>
      );
    })}
  </div>
);
