import {
  type Product,
  toProductId,
  toProductKey,
} from "../entities/Products/index.js";

import type { ClassifySummary, RagDeps } from "./classifyItems.js";
import type { GroundTruth } from "./groundTruth.js";

// "Coca-Cola", "coca cola" and "COCA COLA" are the same brand.
const normalizeBrand = (brand: string | null) =>
  brand
    ?.normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || null;

const bold = (text: string, isWrong: boolean) =>
  isWrong ? `**${text}**` : text;

const percent = (part: number, total: number) =>
  total ? `${((part / total) * 100).toFixed(0)}%` : "-";

type Row = GroundTruth[number] & {
  got?: Product;
  isBrandRight: boolean;
  isCategoryRight: boolean;
};

const accuracyLine = (label: string, rows: Row[]) => {
  const classified = rows.filter(({ got }) => got);
  const brandHits = classified.filter((row) => row.isBrandRight).length;
  const categoryHits = classified.filter((row) => row.isCategoryRight).length;
  const bothHits = classified.filter(
    (row) => row.isBrandRight && row.isCategoryRight,
  ).length;

  return `| ${label} | ${rows.length} | ${classified.length} | ${brandHits} (${percent(brandHits, classified.length)}) | ${categoryHits} (${percent(categoryHits, classified.length)}) | ${bothHits} (${percent(bothHits, classified.length)}) |`;
};

export const evaluateRag = async (
  groundTruth: GroundTruth,
  { products }: Pick<RagDeps, "products">,
  lastRun?: ClassifySummary,
) => {
  const catalog = await products.listProducts();
  const productMap = new Map(catalog.map((product) => [toProductId(product), product]));

  const rows: Row[] = groundTruth.map((expected) => {
    const product = productMap.get(toProductId(toProductKey(expected)));

    return {
      ...expected,

      got: product,

      isBrandRight: product
        ? normalizeBrand(product.brand) === normalizeBrand(expected.brand)
        : false,

      isCategoryRight: product?.category === expected.category,
    };
  });

  const categoryCounts = new Map<string, number>();

  for (const { category } of catalog)
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);

  const misses = rows.flatMap(({ got, ...row }) =>
    got && (!row.isBrandRight || !row.isCategoryRight) ? [{ ...row, got }] : [],
  );

  const header =
    "| Grupo | Itens | Classificados | Marca | Categoria | Marca + categoria |\n| --- | --- | --- | --- | --- | --- |";

  const markdown = `# Avaliação do RAG

Gerado em ${new Date().toISOString()}

## Configuração da rodada

${lastRun ? `\`\`\`json\n${JSON.stringify(lastRun, null, 2)}\n\`\`\`` : "Sem registro da última rodada (data/rag/last_run.json)."}

## Acurácia contra o gabarito (${groundTruth.length} itens)

${header}
${accuracyLine("Total", rows)}
${accuracyLine("clear", rows.filter((row) => row.difficulty === "clear"))}
${accuracyLine("abbreviated", rows.filter((row) => row.difficulty === "abbreviated"))}
${accuracyLine("no_brand", rows.filter((row) => row.difficulty === "no_brand"))}

## Erros (${misses.length})

| Descrição | Esperado | Obtido | Confiança |
| --- | --- | --- | --- |
${misses
  .map(
    ({ description, brand, category, got, isBrandRight, isCategoryRight }) =>
      `| ${description} | ${brand ?? "null"} / ${category} | ${bold(got.brand ?? "null", !isBrandRight)} / ${bold(got.category, !isCategoryRight)} | ${got.confidence} |`,
  )
  .join("\n")}

## Catálogo inteiro

- Produtos classificados: ${catalog.length}
- Marcados para revisão: ${catalog.filter(({ needsReview }) => needsReview).length} (${percent(catalog.filter(({ needsReview }) => needsReview).length, catalog.length)})
- Sem marca (null): ${catalog.filter(({ brand }) => !brand).length}
- Categorias distintas: ${categoryCounts.size}

| Categoria | Produtos |
| --- | --- |
${[...categoryCounts]
  .sort((a, b) => b[1] - a[1])
  .map(([category, count]) => `| ${category} | ${count} |`)
  .join("\n")}
`;

  return { rows, markdown };
};
