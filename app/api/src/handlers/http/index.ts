import { submissionRoutes } from "./submissions/index.js";

export type * from "./definition.js";

export const httpRoutes = [
  //
  ...submissionRoutes,
];
