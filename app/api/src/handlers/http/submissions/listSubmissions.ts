import { z } from "zod";

import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listSubmissions: HttpRoute = {
  method: "GET",
  path: "/submissions",

  handle: async ({ query }) => {
    const parsed = querySchema.safeParse(query);

    if (!parsed.success)
      return { status: 400, body: { error: "invalid_limit" } };

    const { SubmissionsRepository } = inject.provide("SubmissionsRepository");

    return {
      status: 200,
      body: await SubmissionsRepository.listRecentSubmissions(
        parsed.data.limit,
      ),
    };
  },
};
