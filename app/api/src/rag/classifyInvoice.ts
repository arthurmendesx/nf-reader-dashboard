import type { PanelistsRepository } from "../entities/Panelists/repositories/index.js";
import type { PurchasedItem } from "../entities/Panelists/index.js";
import { toProductId, toProductKey } from "../entities/Products/index.js";

import { type RagDeps, classifyItems } from "./classifyItems.js";

type ClassifyInvoiceDeps = Omit<RagDeps, "panelists"> & {
  panelists: Pick<
    PanelistsRepository,
    "listInvoiceItems" | "setItemClassification"
  >;
};

// RAG over one redeemed invoice's items (open run: new categories allowed), then the
// classification is copied onto each purchased item. Products already in the catalog are
// not classified again. An item whose classification failed stays out of the indexes.
export const classifyInvoice = async (
  { panelistId, accessKey }: Pick<PurchasedItem, "panelistId" | "accessKey">,
  { panelists, ...deps }: ClassifyInvoiceDeps,
) => {
  const purchasedItems = await panelists.listInvoiceItems({
    panelistId,
    accessKey,
  });

  await classifyItems(
    {},
    { ...deps, panelists: { listPurchasedItems: async () => purchasedItems } },
  );

  const productMap = new Map(
    (await deps.products.getProducts(purchasedItems.map(toProductKey))).map(
      (product) => [toProductId(product), product],
    ),
  );

  const classifiedItems = purchasedItems.map((item) => ({
    item,
    product: productMap.get(toProductId(toProductKey(item))),
  }));

  await Promise.all(
    classifiedItems.flatMap(({ item, product }) =>
      product
        ? [
            panelists.setItemClassification({
              panelistId: item.panelistId,
              accessKey: item.accessKey,
              code: item.code,
              issuedAt: item.issuedAt,
              category: product.category,
              segment: product.segment,
            }),
          ]
        : [],
    ),
  );

  return classifiedItems;
};
