import { z } from "zod";

import { PRODUCT_SEGMENTS } from "../../../entities/Products/index.js";
import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

const querySchema = z.discriminatedUnion("queryType", [
  z.object({ queryType: z.literal("category"), value: z.string() }),

  z.object({
    queryType: z.literal("segment"),
    value: z.enum(PRODUCT_SEGMENTS),
  }),
]);

export const listItems: HttpRoute = {
  method: "GET",
  path: "/items",

  handle: async ({ query }) => {
    const parsed = querySchema.safeParse(query);

    if (!parsed.success)
      return { status: 400, body: { error: "invalid_parameters" } };

    const filter = parsed.data;

    const { PanelistsRepository } = inject.provide("PanelistsRepository");

    return {
      status: 200,
      body:
        filter.queryType === "segment"
          ? await PanelistsRepository.listSegmentItems({
              segment: filter.value,
            })
          : await PanelistsRepository.listCategoryItems({
              category: filter.value,
            }),
    };
  },
};
