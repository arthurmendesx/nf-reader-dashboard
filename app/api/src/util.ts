// Runs fn over the items with at most `limit` in parallel, keeping the result order.
export const mapWithLimit = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const index = next++;

      results[index] = await fn(items[index]);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );

  return results;
};

export const countBy = <T>(items: T[], getKey: (item: T) => string) => {
  const counts: Record<string, number> = {};

  for (const item of items)
    counts[getKey(item)] = (counts[getKey(item)] ?? 0) + 1;

  return counts;
};

// every field quoted
export const toCsvRow = (fields: unknown[]) =>
  fields
    .map((field) => `"${String(field ?? "").replace(/"/g, '""')}"`)
    .join(",");

// Simple CSV reader: quoted fields, line breaks inside quotes.
export const parseCsv = (text: string): Record<string, string>[] => {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let isQuoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (isQuoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') isQuoted = false;
      else field += char;
    } else if (char === '"') isQuoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;

      row.push(field);
      field = "";

      if (row.length > 1 || row[0] !== "") rows.push(row);

      row = [];
    } else field += char;
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  const [headers, ...body] = rows;

  return body.map((values) =>
    Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ""])),
  );
};

export type FetchFn = typeof fetch;

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
