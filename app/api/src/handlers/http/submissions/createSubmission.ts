import { z } from "zod";

import { inject } from "../../../injectors/index.js";

import type { HttpRoute } from "../definition.js";

const bodySchema = z.object({
  panelistId: z.number().int(),
  qrText: z.string().trim().min(1),
});

// Answers at once with the id; the queue does the work and the web polls GET /submissions/:id.
export const createSubmission: HttpRoute = {
  method: "POST",
  path: "/submissions",

  handle: async ({ body }) => {
    const parsed = bodySchema.safeParse(body);

    if (!parsed.success)
      return { status: 400, body: { error: "invalid_body" } };

    const { panelistId, qrText } = parsed.data;

    const { SubmissionsRepository, AsyncProvider } = inject.provide(
      "SubmissionsRepository",
      "AsyncProvider",
    );

    const submission = await SubmissionsRepository.createSubmission({
      panelistId,
      qrText,
    });

    await AsyncProvider.dispatch({
      event: "VALIDATE_RECEIPT",
      payload: { submissionId: submission.id, panelistId, qrText },
    });

    return { status: 202, body: { submissionId: submission.id } };
  },
};
