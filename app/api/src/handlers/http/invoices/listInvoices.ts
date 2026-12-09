import { z } from "zod";

import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  panelistId: z.coerce.number().int().min(1).optional(),
});

export const listInvoices: HttpRoute = {
  method: "GET",
  path: "/invoices",

  handle: async ({ query }) => {
    const parsed = querySchema.safeParse(query);

    if (!parsed.success)
      return { status: 400, body: { error: "invalid_parameters" } };

    const { limit, panelistId } = parsed.data;

    const { InvoicesRepository } = inject.provide("InvoicesRepository");

    return {
      status: 200,
      body:
        panelistId === undefined
          ? await InvoicesRepository.listRecentInvoices(limit)
          : await InvoicesRepository.listPanelistInvoices({
              panelistId,
              limit,
            }),
    };
  },
};
