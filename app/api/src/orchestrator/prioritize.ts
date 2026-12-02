import type { Invoice } from "../types.js";

import { isSupermarketCnae, loadBrasilApi } from "./checkBrasilApi.js";
import type { BatchOptions, Deps } from "./types.js";

export const PRIORITIZATION_POOL_FACTOR = 3; // valid candidates evaluated per batch slot

// Non-supermarket CNAE first, unknown CNAE next, supermarkets last; keeps the original order inside each group.
export const prioritizeNonSupermarket = async (
  invoices: Invoice[],
  options: BatchOptions,
  deps: Deps,
) => {
  const rankByImageMap = new Map<string, number>();

  for (const invoice of invoices) {
    const hasInfo = await loadBrasilApi(invoice, options, deps);

    const cnae =
      hasInfo && invoice.brasilApi?.status === 200
        ? invoice.brasilApi.cnae_fiscal
        : undefined;

    rankByImageMap.set(
      invoice.image,
      cnae === undefined ? 1 : isSupermarketCnae(cnae) ? 2 : 0,
    );

    deps.invoices.save(invoice);
  }

  return invoices
    .map((invoice, order) => ({ invoice, order }))
    .sort(
      (a, b) =>
        (rankByImageMap.get(a.invoice.image) ?? 1) -
          (rankByImageMap.get(b.invoice.image) ?? 1) || a.order - b.order,
    )
    .slice(0, options.batchSize)
    .map(({ invoice }) => invoice);
};
