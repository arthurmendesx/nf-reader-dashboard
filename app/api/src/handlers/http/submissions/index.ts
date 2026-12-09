import { createSubmission } from "./createSubmission.js";
import { getSubmission } from "./getSubmission.js";
import { listSubmissions } from "./listSubmissions.js";

export const submissionRoutes = [
  createSubmission,
  getSubmission,
  listSubmissions,
];
