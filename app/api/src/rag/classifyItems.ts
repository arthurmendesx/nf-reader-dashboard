import {
  EMBEDDING_MODEL,
  LLM_CLASSIFIER_MODEL,
  RAG_MIN_SIMILARITY,
  RAG_TOP_K,
  REVIEW_THRESHOLD,
} from "../config.js";

import { CATEGORY_CATALOG, isLabelOfAnotherCategory } from "../analytics/categoryCatalog.js";
import type { PanelistsRepository } from "../entities/Panelists/repositories/index.js";
import type { PurchasedItem } from "../entities/Panelists/index.js";
import type { ProductsRepository } from "../entities/Products/repositories/index.js";
import {
  type ProductKey,
  fromProductId,
  normalizeDescription,
  toProductId,
  toProductKey,
} from "../entities/Products/index.js";

import type { IAIEmbeddingProvider } from "../providers/aiEmbedding/index.js";
import type {
  IAIProductClassifierProvider,
  Neighbour,
} from "../providers/aiProductClassifier/index.js";
import type { IVectorStoreProvider } from "../providers/vectorStore/index.js";

export type RagDeps = {
  panelists: Pick<PanelistsRepository, "listPurchasedItems">;
  products: Pick<
    ProductsRepository,
    "getProducts" | "saveProduct" | "listProducts" | "deleteProduct"
  >;
  embedding: IAIEmbeddingProvider;
  vectorStore: IVectorStoreProvider;
  classifier: IAIProductClassifierProvider;
  log?: (message: string) => void;
};

export type ClassifyOptions = {
  // given: closed run, the classifier must pick one of these subcategories
  closedCategories?: string[];
  limit?: number;
  // only the products of the next N invoices that still have unclassified products
  invoiceLimit?: number;
  topK?: number;
};

type ProductToClassify = {
  id: string;
  key: ProductKey;
  description: string;
  accessKey: string; // the first invoice where the product appears
};

// The same product bought in several invoices is classified once, in a fixed order:
// invoice by invoice, then by product.
const toUniqueProducts = (items: PurchasedItem[]): ProductToClassify[] => {
  const productMap = new Map<string, ProductToClassify>();

  for (const item of items) {
    const key = toProductKey(item);
    const id = toProductId(key);

    if (!productMap.has(id))
      productMap.set(id, {
        id,
        key,
        description: item.description,
        accessKey: item.accessKey,
      });
  }

  return [...productMap.values()].sort(
    (a, b) =>
      a.accessKey.localeCompare(b.accessKey) || a.id.localeCompare(b.id),
  );
};

export const classifyItems = async (
  { closedCategories, limit, invoiceLimit, topK = RAG_TOP_K }: ClassifyOptions,
  { panelists, products, embedding, vectorStore, classifier, log }: RagDeps,
) => {
  const isClosed = Boolean(closedCategories?.length);

  const uniqueProducts = toUniqueProducts(await panelists.listPurchasedItems());

  const knownProducts = await products.getProducts(
    uniqueProducts.map(({ key }) => key),
  );
  const classifiedIds = new Set(knownProducts.map(toProductId));

  const unclassified = uniqueProducts.filter(
    ({ id }) => !classifiedIds.has(id),
  );

  const classifiable = unclassified.filter(({ description }) =>
    normalizeDescription(description),
  );

  const invoiceKeys = [
    ...new Set(classifiable.map(({ accessKey }) => accessKey)),
  ].slice(0, invoiceLimit);

  const pending = classifiable
    .filter(({ accessKey }) => invoiceKeys.includes(accessKey))
    .slice(0, limit);

  const invoiceCount = new Set(pending.map(({ accessKey }) => accessKey)).size;

  const summary = {
    settings: {
      mode: isClosed ? "closed" : "open",
      embeddingModel: EMBEDDING_MODEL,
      classifierModel: LLM_CLASSIFIER_MODEL,
      topK,
      minSimilarity: RAG_MIN_SIMILARITY,
      reviewThreshold: REVIEW_THRESHOLD,
    },

    products: uniqueProducts.length,
    alreadyClassified: uniqueProducts.length - unclassified.length,
    emptyDescription: unclassified.filter(
      ({ description }) => !normalizeDescription(description),
    ).length,

    invoices: invoiceCount,
    classified: 0,
    withNeighbours: 0,
    withoutNeighbours: 0,
    needsReview: 0,
    labelMismatch: 0,
    failed: 0,

    embeddingTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
  };

  if (!pending.length) return summary;

  const subcategories = new Set(
    closedCategories ??
      (await products.listProducts()).map(({ category }) => category),
  );

  const { vectors, inputTokens: embeddingTokens } = await embedding.embed(
    pending.map(({ description }) => normalizeDescription(description)),
  );

  summary.embeddingTokens = embeddingTokens;

  let invoiceIndex = 0;

  // One at a time: each product becomes a neighbour of the next.
  for (const [index, product] of pending.entries()) {
    const vector = vectors[index];

    if (product.accessKey !== pending[index - 1]?.accessKey)
      log?.(
        `\ninvoice ${++invoiceIndex}/${invoiceCount} ${product.accessKey} (${pending.filter(({ accessKey }) => accessKey === product.accessKey).length} products)`,
      );

    const matches = topK
      ? (await vectorStore.findNearest(vector, topK)).filter(
          ({ score }) => score >= RAG_MIN_SIMILARITY,
        )
      : [];

    const neighbourMap = new Map(
      (
        await products.getProducts(matches.map(({ id }) => fromProductId(id)))
      ).map((neighbour) => [toProductId(neighbour), neighbour]),
    );

    // a vector whose product was never saved (interrupted run) is skipped
    const neighbours: Neighbour[] = matches.flatMap(({ id, score }) => {
      const neighbour = neighbourMap.get(id);

      return neighbour
        ? [
            {
              description: neighbour.description,
              brand: neighbour.brand,
              categoryId: neighbour.categoryId ?? null,
              subcategory: neighbour.category,
              score,
            },
          ]
        : [];
    });

    try {
      const { classification, inputTokens, outputTokens } =
        await classifier.classify({
          description: product.description,
          neighbours,
          catalog: CATEGORY_CATALOG,
          subcategories: [...subcategories],
          isClosed,
        });

      const { brand, categoryId, subcategory, confidence } = classification;
      const category = CATEGORY_CATALOG.find(({ id }) => id === categoryId);

      const isMismatch = Boolean(categoryId && isLabelOfAnotherCategory(categoryId, subcategory));
      const needsReview = confidence < REVIEW_THRESHOLD || isMismatch;

      // Vector first: a product saved without its vector would never be anyone's neighbour.
      await vectorStore.upsert(product.id, vector);

      await products.saveProduct({
        ...product.key,
        description: product.description,

        brand,
        categoryId,
        category: subcategory,
        segment: category?.segment ?? "outros",
        confidence,
        needsReview,
      });

      subcategories.add(subcategory);

      log?.(
        `  ${product.description.padEnd(40)} -> ${brand ?? "(no brand)"} | ${categoryId ?? "(no category)"} › ${subcategory} | ${confidence}${needsReview ? " REVIEW" : ""}${isMismatch ? " MISMATCH" : ""} | ${neighbours.length} neighbours`,
      );

      summary.classified++;
      summary[neighbours.length ? "withNeighbours" : "withoutNeighbours"]++;
      if (needsReview) summary.needsReview++;
      if (isMismatch) summary.labelMismatch++;

      summary.inputTokens += inputTokens;
      summary.outputTokens += outputTokens;
    } catch (error) {
      summary.failed++;

      log?.(
        `  ${product.description.padEnd(40)} -> FAILED: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  return summary;
};

export type ClassifySummary = Awaited<ReturnType<typeof classifyItems>>;
