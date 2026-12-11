import { z } from "zod";

import {
  parseQueryParams,
  queryIds,
  runQuery,
} from "../../../analytics/queries/index.js";

import type { HttpRoute } from "../definition.js";

const bodySchema = z.object({
  queryId: z.enum(queryIds),
  params: z.record(z.string(), z.unknown()).default({}),
});

// Runs one registered analytics query over the DuckDB snapshot (`pnpm pipeline analyticsBuild`).
export const runAnalyticsQuery: HttpRoute = {
  method: "POST",
  path: "/analytics/query",

  handle: async ({ body }) => {
    const parsedBody = bodySchema.safeParse(body);

    if (!parsedBody.success)
      return { status: 400, body: { error: "unknownQuery" } };

    const { queryId, params } = parsedBody.data;
    const parsedParams = parseQueryParams(queryId, params);

    if (!parsedParams.success)
      return { status: 400, body: { error: "invalidParameters" } };

    const startedAt = Date.now();

    try {
      const answer = await runQuery(queryId, parsedParams.data);

      return {
        status: 200,
        body: { queryId, ms: Date.now() - startedAt, ...answer },
      };
    } catch (error) {
      const isMissing =
        error instanceof Error &&
        /No such file|does not exist/i.test(error.message);

      if (isMissing)
        return { status: 503, body: { error: "analyticsNotBuilt" } };

      throw error;
    }
  },
};
