import type { IBrasilApiProvider } from "../../../providers/brasilApi/definition.js";
import type { CompaniesRepository } from "../repositories/index.js";

import { toCompany } from "./toCompany.js";

type EnsureCompanyParams = {
  cnpj: string;
  companies: Pick<CompaniesRepository, "getCompany" | "saveCompany">;
  brasilApi: Pick<IBrasilApiProvider, "lookup">;
};

// COMPANY first, BrasilAPI only for an unknown CNPJ or one saved without a city. "not_found"
// only when BrasilAPI says the CNPJ does not exist; a network failure is "unavailable" (or
// "known", if an incomplete COMPANY exists) and never blocks a receipt.
export const ensureCompany = async ({ cnpj, companies, brasilApi }: EnsureCompanyParams) => {
  const known = await companies.getCompany(cnpj);

  if (known?.city) return "known";

  const { info } = await brasilApi.lookup(cnpj);

  if (info.status === 404) return "not_found";

  if (info.status !== 200) return known ? "known" : "unavailable";

  await companies.saveCompany(toCompany(cnpj, info));

  return "saved";
};
