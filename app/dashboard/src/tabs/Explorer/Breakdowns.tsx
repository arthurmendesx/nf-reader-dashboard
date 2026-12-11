import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { QueryResponse } from "../../analytics";

type Picked = QueryResponse<"searchLines">["picked"];

// Same visual for every cut: how many of the found receipts fall in each group. The API sends
// the top 10 per cut, counted over every match of the chosen bucket.
const BREAKDOWNS: { title: string; key: "brand" | "category" | "storeUf" }[] = [
  { title: "Notas por marca", key: "brand" },
  { title: "Notas por categoria", key: "category" },
  { title: "Notas por UF da loja", key: "storeUf" },
];

export const Breakdowns = ({ picked }: { picked: Picked }) => (
  <div className="breakdowns">
    {BREAKDOWNS.map(({ title, key }) => {
      const rows = picked[key].map(({ name, receipts }) => ({
        name: name ?? "sem informação",
        receipts,
      }));

      return (
        <section key={title} className="panel chart">
          <h3>{title}</h3>
          <p className="muted">
            base: {picked.receipts} notas encontradas · até {rows.length} grupos
          </p>
          <ResponsiveContainer width="100%" height={36 + rows.length * 28}>
            <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24 }}>
              <XAxis type="number" allowDecimals={false} hide />
              <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value) => [`${value} de ${picked.receipts} notas`, "notas"]}
              />
              <Bar
                dataKey="receipts"
                fill="currentColor"
                radius={[0, 4, 4, 0]}
                label={{ position: "right", fontSize: 12 }}
              />
            </BarChart>
          </ResponsiveContainer>
        </section>
      );
    })}
  </div>
);
