import { toRedeemedItems } from "../entities/Invoices/index.js";
import { inject } from "../injectors/index.js";
import type { InvoiceStore } from "../store/invoices.js";

// No real panelists yet: the invoices are spread across these mock ids.
const MOCK_PANELIST_IDS = [1001, 1002, 1003, 1004, 1005];

// Loads every normalized invoice into the table as a redemption by a mock panelist.
export const seedPurchasedItems = async (invoiceStore: InvoiceStore) => {
  const { InvoicesRepository } = inject.provide("InvoicesRepository");

  const normalizedInvoices = invoiceStore
    .all()
    .flatMap(({ normalized }) => (normalized?.items.length ? [normalized] : []))
    .sort((a, b) => a.accessKey.localeCompare(b.accessKey));

  const result = { redeemed: 0, alreadyRedeemed: 0, items: 0 };

  for (const [index, invoice] of normalizedInvoices.entries()) {
    const items = toRedeemedItems(invoice);

    try {
      await InvoicesRepository.redeem({
        panelistId: MOCK_PANELIST_IDS[index % MOCK_PANELIST_IDS.length],
        accessKey: invoice.accessKey,
        items,
      });

      result.redeemed++;
      result.items += items.length;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TransactionCanceledException")
        throw error;

      result.alreadyRedeemed++;
    }
  }

  return result;
};
