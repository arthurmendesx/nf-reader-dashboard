import { classifyInvoice } from "../../../../../rag/index.js";

import { AsyncHandler } from "../definition.js";

// Last step of a submission: classify its items and show them on the submission.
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

    const classifiedItems = await classifyInvoice(
      { panelistId, accessKey },
      {
        panelists: this.PanelistsRepository,
        products: this.ProductsRepository,
        embedding: this.AIEmbeddingProvider,
        vectorStore: this.VectorStoreProvider,
        classifier: this.AIProductClassifierProvider,
        log: (message) => console.error(message),
      },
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
