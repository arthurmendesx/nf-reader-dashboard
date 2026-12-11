import { dynamodbProvider, schema, table } from "../../_database/index.js";
import { type PurchasedItem, ePurchasedItem } from "../../Panelists/index.js";
import { type AIReading, type Invoice, eInvoice } from "../schema/index.js";

// DynamoDB transactions take at most 100 operations: the invoice + its items.
const MAX_ITEMS = 99;

type RedeemParams = {
  panelistId: number;
  accessKey: string;
  aiReading?: AIReading;
  items: Omit<PurchasedItem, "panelistId" | "accessKey">[];
};

export class InvoicesRepository {
  private db = schema.from(eInvoice);

  // Present when some panelist already redeemed this access key.
  getInvoice(accessKey: string) {
    return this.db.get({ accessKey });
  }

  listInvoices() {
    return this.db.listAll();
  }

  listRecentInvoices(limit: number) {
    return this.db.list({ limit, retrieveOrder: "DESC" });
  }

  listPanelistInvoices({
    panelistId,
    limit,
  }: Pick<Invoice, "panelistId"> & { limit: number }) {
    return this.db.queryIndex.byPanelist.custom({
      panelistId,
      limit,
      retrieveOrder: "DESC",
    });
  }

  // `redeemedAt` rebuilds the byPanelist range key: an update only indexes what it receives.
  async setOwner({
    accessKey,
    panelistId,
    redeemedAt,
  }: Omit<Invoice, "aiReading">) {
    await this.db.update({ accessKey, values: { panelistId, redeemedAt } });
  }

  // Only for an invoice redeemed with no items, so it can be redeemed again from a reading.
  async deleteInvoice(accessKey: string) {
    await this.db.delete({ accessKey });
  }

  // Throws TransactionCanceledException when any panelist already redeemed the access key.
  async redeem({ panelistId, accessKey, aiReading, items }: RedeemParams) {
    if (items.length > MAX_ITEMS)
      throw new Error(`invoice ${accessKey} has more than ${MAX_ITEMS} items`);

    const [invoice, ...purchasedItems] = table.ejectTransactParams([
      eInvoice.transactCreateParams({
        accessKey,
        panelistId,
        ...(aiReading && { aiReading }),
      }),

      ...items.map((item) =>
        ePurchasedItem.transactCreateParams({ ...item, panelistId, accessKey }),
      ),
    ]);

    if (!invoice.create) throw new Error("unexpected invoice operation");

    await dynamodbProvider.transaction([
      {
        create: {
          ...invoice.create,

          // The lib types transaction create conditions as `never` (it omits every key),
          // but sends them: this is what makes the redemption fail on a used key.
          conditions: [{ operation: "not_exists", property: "_pk" }] as never,
        },
      },

      ...purchasedItems,
    ]);
  }
}
