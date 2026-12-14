import {
  CATEGORY_CATALOG,
  type CategoryId,
  NO_CATEGORY,
} from "../analytics/categoryCatalog.js";
import type { PanelistsRepository } from "../entities/Panelists/repositories/index.js";
import {
  type ProductKey,
  toProductId,
  toProductKey,
} from "../entities/Products/index.js";
import type { ProductsRepository } from "../entities/Products/repositories/index.js";

type CorrectProductDeps = {
  products: Pick<ProductsRepository, "getProduct" | "saveProduct">;
  panelists: Pick<PanelistsRepository, "listPurchasedItems" | "setItemClassification">;
};

export type CorrectProductParams = ProductKey & {
  categoryId: CategoryId | typeof NO_CATEGORY;
  subcategory?: string;
};

// A person's correction of one product. It wins over the classifier (the product keeps the
// category it was given) and leaves the review queue. The purchased items of that product
// get the same label and segment, as `classifyInvoice` would have written them.
export const correctProduct = async (
  { categoryId, subcategory, ...key }: CorrectProductParams,
  { products, panelists }: CorrectProductDeps,
) => {
  const product = await products.getProduct(key);

  if (!product) throw new Error(`product not found: ${key.cnpjRoot}#${key.code}`);

  const category = CATEGORY_CATALOG.find(({ id }) => id === categoryId);

  if (!category && categoryId !== NO_CATEGORY)
    throw new Error(`unknown category: ${categoryId}`);

  const corrected = {
    ...product,
    categoryId: category?.id ?? null,
    category: subcategory?.trim() || product.category,
    segment: category?.segment ?? "outros",
    needsReview: false,
  };

  await products.saveProduct(corrected);

  const productId = toProductId(key);
  const items = (await panelists.listPurchasedItems()).filter(
    (item) => toProductId(toProductKey(item)) === productId,
  );

  await Promise.all(
    items.map((item) =>
      panelists.setItemClassification({
        panelistId: item.panelistId,
        accessKey: item.accessKey,
        code: item.code,
        issuedAt: item.issuedAt,
        category: corrected.category,
        segment: corrected.segment,
      }),
    ),
  );

  return { before: product, after: corrected, items: items.length };
};
