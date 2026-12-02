import {
  toProductId,
  toProductKey,
} from "../../../../../entities/Products/index.js";
import { classifyItems } from "../../../../../rag/index.js";

import { AsyncHandler } from "../definition.js";

// RAG over this invoice's items only (open run: new categories allowed). Products already
// in the catalog are not classified again.
export class ClassifyInvoiceItems extends AsyncHandler({
  event: "CLASSIFY_INVOICE_ITEMS",

  providers: [
    "SubmissionsRepository",
    "PanelistsRepository",
    "ProductsRepository",
    "AIEmbeddingProvider",
    "VectorStoreProvider",
    "AIProductClassifierProvider",
  ],
}) {
  async onEvent() {
    const { submissionId, panelistId, accessKey } = this.payload;

    const purchasedItems = await this.PanelistsRepository.listInvoiceItems({
      panelistId,
      accessKey,
    });

    await classifyItems(
      {},
      {
        // the RAG reads its items from here: only this invoice's
        panelists: { listPurchasedItems: async () => purchasedItems },
        products: this.ProductsRepository,
        embedding: this.AIEmbeddingProvider,
        vectorStore: this.VectorStoreProvider,
        classifier: this.AIProductClassifierProvider,
        log: (message) => console.error(message),
      },
    );

    const productMap = new Map(
      (
        await this.ProductsRepository.getProducts(
          purchasedItems.map(toProductKey),
        )
      ).map((product) => [toProductId(product), product]),
    );

    const classifiedItems = purchasedItems.map((item) => ({
      item,
      product: productMap.get(toProductId(toProductKey(item))),
    }));

    // an item whose classification failed has no product and stays out of the indexes
    await Promise.all(
      classifiedItems.flatMap(({ item, product }) =>
        product
          ? [
              this.PanelistsRepository.setItemClassification({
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

    await this.SubmissionsRepository.updateSubmission(submissionId, {
      step: "done",
      items: classifiedItems.map(({ item, product }) => ({
        description: item.description,
        total: item.total,

        brand: product?.brand ?? null,
        category: product?.category ?? null,
        segment: product?.segment ?? null,
        needsReview: product?.needsReview ?? false,
      })),
    });
  }

  async catch() {
    await this.SubmissionsRepository.failSubmission(
      this.payload.submissionId,
      "classify_items_failed",
    );
  }
}
