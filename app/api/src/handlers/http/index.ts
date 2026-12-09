import { analyticsRoutes } from "./analytics/index.js";
import { invoiceRoutes } from "./invoices/index.js";
import { itemRoutes } from "./items/index.js";
import { productRoutes } from "./products/index.js";
import { submissionRoutes } from "./submissions/index.js";

export type * from "./definition.js";

export const httpRoutes = [
  ...analyticsRoutes,
  ...invoiceRoutes,
  ...itemRoutes,
  ...productRoutes,
  ...submissionRoutes,
];
