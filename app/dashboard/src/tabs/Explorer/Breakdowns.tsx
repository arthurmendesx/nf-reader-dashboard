import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { type SearchLine, countDistinct } from "../../analytics";

const MAX_BARS = 10;

// Same visual for every cut: how many of the found receipts fall in each group.
const BREAKDOWNS: { title: string; group: (line: SearchLine) => string | null }[] = [
  { title: "Notas por marca", group: ({ brand }) => brand },
  { title: "Notas por categoria", group: ({ category }) => category },
  { title: "Notas por UF da loja", group: ({ store_uf }) => store_uf },
];

const toRows = (lines: SearchLine[], group: (line: SearchLine) => string | null) => {
  const receiptsByGroup = new Map<string, Set<string>>();

  for (const line of lines) {
    const name = group(line) ?? "sem informação";
    const receipts = receiptsByGroup.get(name) ?? new Set();

    receipts.add(line.access_key);
    receiptsByGroup.set(name, receipts);
  }

  return [...receiptsByGroup]
    .map(([name, receipts]) => ({ name, receipts: receipts.size }))
    .sort((a, b) => b.receipts - a.receipts)
    .slice(0, MAX_BARS);
};

export const Breakdowns = ({ lines }: { lines: SearchLine[] }) => {
  const totalReceipts = countDistinct(lines, ({ access_key }) => access_key);

  return (
    <div className="breakdowns">
      {BREAKDOWNS.map(({ title, group }) => {
        const rows = toRows(lines, group);

        return (
          <section key={title} className="panel chart">
            <h3>{title}</h3>
            <p className="muted">
              base: {totalReceipts} notas encontradas · até {MAX_BARS} grupos
            </p>
            <ResponsiveContainer width="100%" height={36 + rows.length * 28}>
              <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" allowDecimals={false} hide />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value) => [`${value} de ${totalReceipts} notas`, "notas"]} />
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
};
