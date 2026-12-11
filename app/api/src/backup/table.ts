import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { BatchWriteCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";

import { dynamo, paths } from "../config.js";
import { documentClient } from "../entities/_database/index.js";

type Item = Record<string, unknown>;

// DynamoDB takes at most 25 puts per batch.
const BATCH_SIZE = 25;

const countByType = (items: Item[]) =>
  items.reduce<Record<string, number>>((counts, { _type }) => {
    const type = String(_type ?? "unknown");

    return { ...counts, [type]: (counts[type] ?? 0) + 1 };
  }, {});

const scanAll = async () => {
  const items: Item[] = [];
  let startKey: Item | undefined;

  do {
    const page = await documentClient.send(
      new ScanCommand({ TableName: dynamo.table, ExclusiveStartKey: startKey }),
    );

    items.push(...(page.Items ?? []));
    startKey = page.LastEvaluatedKey;
  } while (startKey);

  return items;
};

// Every item, keys included, in one JSON file under data/backups. Take one before any change
// that rewrites or deletes items (AGENTS.md 4.0.1).
export const backupTable = async () => {
  const items = await scanAll();
  const file = join(
    paths.backups,
    `${dynamo.table}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );

  await mkdir(paths.backups, { recursive: true });
  await writeFile(file, JSON.stringify(items));

  return { file, items: items.length, byType: countByType(items) };
};

// Puts every item of a backup back. It never deletes: items created after the backup stay.
export const restoreTable = async (file: string) => {
  const items: Item[] = JSON.parse(await readFile(file, "utf8"));

  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    let pending: Item[] = items
      .slice(start, start + BATCH_SIZE)
      .map((Item) => ({ PutRequest: { Item } }));

    while (pending.length) {
      const result = await documentClient.send(
        new BatchWriteCommand({ RequestItems: { [dynamo.table]: pending } }),
      );

      pending = result.UnprocessedItems?.[dynamo.table] ?? [];
    }
  }

  return { file, restored: items.length, byType: countByType(items) };
};
