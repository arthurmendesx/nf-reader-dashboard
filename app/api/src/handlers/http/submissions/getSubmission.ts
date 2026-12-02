import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

export const getSubmission: HttpRoute = {
  method: "GET",
  path: "/submissions/:id",

  handle: async ({ params }) => {
    const { SubmissionsRepository } = inject.provide("SubmissionsRepository");

    const submission = await SubmissionsRepository.getSubmission(params.id);

    if (!submission) return { status: 404, body: { error: "not_found" } };

    return { status: 200, body: submission };
  },
};
