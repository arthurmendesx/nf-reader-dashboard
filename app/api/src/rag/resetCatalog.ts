import type { RagDeps } from "./classifyItems.js";

// Empties the catalog and the vectors. Invoices and purchased items stay.
export const resetCatalog = async ({
  products,
  vectorStore,
}: Pick<RagDeps, "products" | "vectorStore">) => {
  const catalog = await products.listProducts();

  for (const { cnpjRoot, code } of catalog)
    await products.deleteProduct({ cnpjRoot, code });

  await vectorStore.clear();

  return { deletedProducts: catalog.length };
};
