import { z } from "zod";

import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  needsReview: z.enum(["true"]).optional(),
});

export const listProducts: HttpRoute = {
  method: "GET",
  path: "/products",

  handle: async ({ query }) => {
    const parsed = querySchema.safeParse(query);

    if (!parsed.success)
      return { status: 400, body: { error: "invalid_parameters" } };

    const { limit, needsReview } = parsed.data;

    const { ProductsRepository } = inject.provide("ProductsRepository");

    return {
      status: 200,
      body: needsReview
        ? await ProductsRepository.listReviewProducts(limit)
        : await ProductsRepository.listRecentProducts(limit),
    };
  },
};
