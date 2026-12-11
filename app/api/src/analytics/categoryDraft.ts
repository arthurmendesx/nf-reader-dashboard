import { join } from "node:path";

import { paths } from "../config.js";
import type { CategoryMapping } from "../entities/Categories/index.js";
import { inject } from "../injectors/index.js";

import { buildAnalytics } from "./build.js";
import { NO_CATEGORY } from "../providers/aiCategoryMapper/index.js";

import { CATEGORY_CATALOG, UNMAPPABLE_RAW } from "./categoryCatalog.js";
import { QUERY_CONTRACT, type QueryResponse } from "./contract.js";
import { listRawCategories } from "./categoryMap.js";
import { runQuery } from "./queries/index.js";

type CatalogEntry = (typeof CATEGORY_CATALOG)[number];

const catalogByRaw = new Map<string, CatalogEntry>(
  CATEGORY_CATALOG.flatMap((category) =>
    category.raw.map((raw) => [raw, category] as const),
  ),
);

// The next map: every raw pair of the snapshot against the approved catalog. Listed pairs are
// approved (Arthur approved the list with its raw labels); the classifier's "artigos diversos"
// stays pending; any other pair is returned for the mapper, never guessed here.
export const draftCategoryMap = async () => {
  const { CategoriesRepository } = inject.provide("CategoriesRepository");
  const rawCategories = await listRawCategories();
  const unlisted: string[] = [];
  let drafted = 0;

  for (const { rawSegment, rawCategory } of rawCategories) {
    const key = `${rawSegment}|${rawCategory}`;
    const category = catalogByRaw.get(key);

    if (!category && !UNMAPPABLE_RAW.includes(key)) {
      unlisted.push(key);
      continue;
    }

    const mapping: CategoryMapping = category
      ? {
          rawSegment,
          rawCategory,
          categoryId: category.id,
          label: category.label,
          segment: category.segment,
          status: "approved",
          reason: "catalog",
        }
      : {
          rawSegment,
          rawCategory,
          categoryId: NO_CATEGORY,
          label: rawCategory,
          segment: rawSegment,
          status: "pending",
          reason: "the classifier did not know: reclassify the product",
        };

    await CategoriesRepository.saveDraft(mapping);
    drafted += 1;
  }

  return { rawPairs: rawCategories.length, drafted, unlisted };
};

type CategoriesAnswer = QueryResponse<"categories">;

const categoriesOf = async (file: string) =>
  (await runQuery(
    "categories",
    { excludeAi: false },
    file,
  )) as CategoriesAnswer;

// Builds the current and the draft snapshot from the same data and compares them: the totals
// must match, the pending pairs are listed, and each draft category is counted over distinct
// receipts (a receipt with shampoo and hair dye counts once in Cabelos).
export const compareCategoryMap = async () => {
  const currentFile = join(paths.analytics, "compare-current.duckdb");
  const draftFile = join(paths.analytics, "compare-draft.duckdb");

  await buildAnalytics({ file: currentFile });
  await buildAnalytics({ map: "draft", file: draftFile });

  const [current, draft] = await Promise.all([
    categoriesOf(currentFile),
    categoriesOf(draftFile),
  ]);

  const categoryRows = (answer: CategoriesAnswer) =>
    answer.rows.filter(({ level }) => level === "category");
  const linesIn = (answer: CategoriesAnswer) =>
    categoryRows(answer).reduce((sum, { lines }) => sum + lines, 0);

  return {
    totals: {
      receipts: [current.base.receipts, draft.base.receipts],
      lines: [current.base.lines, draft.base.lines],
      spend: [current.base.spend, draft.base.spend],
      linesInCategories: [linesIn(current), linesIn(draft)],
    },
    categories: [categoryRows(current).length, categoryRows(draft).length],
    notInCatalog: categoryRows(draft)
      .filter(({ groupKey }) => !groupKey.startsWith("cat:"))
      .map(({ groupKey, receipts }) => `${groupKey} (${receipts})`),
    draft: categoryRows(draft).map(
      ({ segment, category, receipts, lines, spend }) => ({
        segment,
        category,
        receipts,
        share: Math.round((1000 * receipts) / draft.base.receipts) / 10,
        lines,
        spend,
      }),
    ),
  };
};

// The draft replaces the live map pair by pair. It must cover every live pair, or a raw label
// would keep a mapping from the old list.
export const publishCategoryMap = async () => {
  const { CategoriesRepository } = inject.provide("CategoriesRepository");
  const [live, drafts] = await Promise.all([
    CategoriesRepository.listMappings(),
    CategoriesRepository.listDrafts(),
  ]);

  const toKey = ({ rawSegment, rawCategory }: CategoryMapping) =>
    `${rawSegment}|${rawCategory}`;
  const draftKeys = new Set(drafts.map(toKey));
  const uncovered = live.map(toKey).filter((key) => !draftKeys.has(key));

  if (uncovered.length)
    throw new Error(`draft does not cover live pairs: ${uncovered.join(", ")}`);

  for (const draft of drafts) await CategoriesRepository.saveMapping(draft);

  return { published: drafts.length };
};
