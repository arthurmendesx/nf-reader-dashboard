import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

// Items live under the panelist's partition: the invoice says which panelist redeemed it.
export const listInvoiceItems: HttpRoute = {
  method: "GET",
  path: "/invoices/:accessKey/items",

  handle: async ({ params }) => {
    const { InvoicesRepository, PanelistsRepository } = inject.provide(
      "InvoicesRepository",
      "PanelistsRepository",
    );

    const invoice = await InvoicesRepository.getInvoice(params.accessKey);

    if (!invoice) return { status: 404, body: { error: "not_found" } };

    return {
      status: 200,
      body: await PanelistsRepository.listInvoiceItems(invoice),
    };
  },
};
