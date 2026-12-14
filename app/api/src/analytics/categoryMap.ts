import { DuckDBInstance } from "@duckdb/node-api";

import { paths } from "../config.js";
import type { CategoryMapping } from "../entities/Categories/index.js";
import { inject } from "../injectors/index.js";
import type { RawCategory } from "../providers/aiCategoryMapper/index.js";

import { CATEGORY_CATALOG } from "./categoryCatalog.js";

const toKey = ({
  rawSegment,
  rawCategory,
}: Pick<CategoryMapping, "rawSegment" | "rawCategory">) =>
  `${rawSegment}|${rawCategory}`;

const toTrimmedKey = ({
  rawSegment,
  rawCategory,
}: Pick<CategoryMapping, "rawSegment" | "rawCategory">) =>
  `${rawSegment.trim()}|${rawCategory.trim()}`;

// Receipts affected per raw pair, read from the last snapshot: it already joins lines,
// receipts and products. Most-affected first, so the review starts where it matters.
export const listRawCategories = async () => {
  const instance = await DuckDBInstance.create(paths.analyticsDb, {
    access_mode: "READ_ONLY",
  });

  try {
    const connection = await instance.connect();
    const reader = await connection.runAndReadAll(`
      SELECT segment AS rawSegment, category AS rawCategory,
        count(DISTINCT access_key)::INTEGER AS receipts
      FROM v_line
      -- A product whose category the classifier picked from the list needs no map.
      WHERE segment IS NOT NULL AND category IS NOT NULL AND classified_category_id IS NULL
      GROUP BY ALL
      ORDER BY receipts DESC, rawSegment, rawCategory`);

    return reader.getRowObjectsJson() as RawCategory[];
  } finally {
    instance.closeSync();
  }
};

// Maps every raw pair that has no mapping yet. Reviewed and earlier proposals are never
// sent again, so a rerun only covers the labels the classifier created since.
export const proposeCategoryMap = async () => {
  const { CategoriesRepository, AICategoryMapperProvider } = inject.provide(
    "CategoriesRepository",
    "AICategoryMapperProvider",
  );

  const [rawCategories, existing] = await Promise.all([
    listRawCategories(),
    CategoriesRepository.listMappings(),
  ]);

  const mappedKeys = new Set(existing.map(toKey));
  const unmapped = rawCategories.filter((raw) => !mappedKeys.has(toKey(raw)));

  if (!unmapped.length) return { proposed: 0, pending: 0 };

  const proposal = await AICategoryMapperProvider.propose({
    rawCategories: unmapped,
    catalog: CATEGORY_CATALOG,
  });

  // The model sometimes echoes a label with stray spaces: the saved pair must be the exact raw
  // one, or the build's join misses it.
  const rawByTrimmedKey = new Map(
    unmapped.map((raw) => [toTrimmedKey(raw), raw] as const),
  );
  const mappings = proposal.mappings.map((mapping) => {
    const raw = rawByTrimmedKey.get(toTrimmedKey(mapping));

    return raw
      ? { ...mapping, rawSegment: raw.rawSegment, rawCategory: raw.rawCategory }
      : mapping;
  });
  const { inputTokens, outputTokens } = proposal;

  // The model must answer every pair it was given, once, and nothing else.
  const answeredKeys = mappings.map(toKey);
  const missing = unmapped
    .map(toKey)
    .filter((key) => !answeredKeys.includes(key));
  const unexpected = answeredKeys.filter(
    (key) => !unmapped.some((raw) => toKey(raw) === key),
  );

  if (
    missing.length ||
    unexpected.length ||
    new Set(answeredKeys).size !== answeredKeys.length
  )
    throw new Error(
      `category map proposal rejected: missing ${missing.join(", ") || "-"}; unexpected ${unexpected.join(", ") || "-"}`,
    );

  for (const { isAmbiguous, ...mapping } of mappings)
    await CategoriesRepository.saveMapping({
      ...mapping,
      status: isAmbiguous ? "pending" : "proposed",
    });

  return {
    proposed: mappings.filter(({ isAmbiguous }) => !isAmbiguous).length,
    pending: mappings.filter(({ isAmbiguous }) => isAmbiguous).length,
    inputTokens,
    outputTokens,
  };
};

// A review correction: the raw pair joins a category of the catalog, already approved.
export const setCategoryMapping = async ({
  rawSegment,
  rawCategory,
  categoryId,
}: Pick<CategoryMapping, "rawSegment" | "rawCategory" | "categoryId">) => {
  const { CategoriesRepository } = inject.provide("CategoriesRepository");

  const current = (await CategoriesRepository.listMappings()).find(
    (mapping) => toKey(mapping) === toKey({ rawSegment, rawCategory }),
  );
  const target = CATEGORY_CATALOG.find(({ id }) => id === categoryId);

  if (!current)
    throw new Error(`no mapping for ${rawSegment} | ${rawCategory}`);
  if (!target) throw new Error(`unknown categoryId ${categoryId}`);

  const corrected: CategoryMapping = {
    ...current,
    categoryId,
    label: target.label,
    segment: target.segment,
    status: "approved",
    reason: "review",
  };

  await CategoriesRepository.saveMapping(corrected);

  return corrected;
};

// After review: every proposal still standing becomes approved. Pending ones stay pending.
export const approveCategoryMap = async () => {
  const { CategoriesRepository } = inject.provide("CategoriesRepository");

  const proposed = (await CategoriesRepository.listMappings()).filter(
    ({ status }) => status === "proposed",
  );

  for (const mapping of proposed)
    await CategoriesRepository.saveMapping({ ...mapping, status: "approved" });

  return { approved: proposed.length };
};
