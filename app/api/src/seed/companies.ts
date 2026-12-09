import { ensureCompany } from "../entities/Companies/index.js";
import { inject } from "../injectors/index.js";

// One COMPANY per store already redeemed, through the same lookup CHECK_COMPANY uses.
// Safe to rerun: a known CNPJ is skipped, and only unknown ones reach BrasilAPI.
export const backfillCompanies = async () => {
  const { InvoicesRepository, CompaniesRepository, BrasilApiProvider } = inject.provide(
    "InvoicesRepository",
    "CompaniesRepository",
    "BrasilApiProvider",
  );

  const invoices = await InvoicesRepository.listInvoices();
  const cnpjs = new Set(invoices.map(({ accessKey }) => accessKey.slice(6, 20)));

  const result = { known: 0, saved: 0, not_found: 0, unavailable: 0 };

  for (const cnpj of cnpjs)
    result[
      await ensureCompany({
        cnpj,
        companies: CompaniesRepository,
        brasilApi: BrasilApiProvider,
      })
    ]++;

  return result;
};
