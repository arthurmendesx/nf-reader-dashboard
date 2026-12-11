import { CategoriesRepository } from "../entities/Categories/repositories/index.js";
import { CompaniesRepository } from "../entities/Companies/repositories/index.js";
import { InvoicesRepository } from "../entities/Invoices/repositories/index.js";
import {
  PanelistProfilesRepository,
  PanelistsRepository,
} from "../entities/Panelists/repositories/index.js";
import { ProductsRepository } from "../entities/Products/repositories/index.js";
import { SubmissionsRepository } from "../entities/Submissions/repositories/index.js";

import { Injector } from "./factory.js";

export const repositories = new Injector({
  CategoriesRepository,

  CompaniesRepository,

  InvoicesRepository,

  PanelistsRepository,
  PanelistProfilesRepository,

  ProductsRepository,

  SubmissionsRepository,
});
