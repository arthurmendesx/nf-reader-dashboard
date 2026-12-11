import { schema } from "../../_database/index.js";
import type { ProductSegment } from "../../Products/index.js";
import { type PurchasedItem, ePurchasedItem } from "../schema/index.js";

type PurchasedItemKey = Pick<
  PurchasedItem,
  "panelistId" | "accessKey" | "code"
>;

export type ItemClassification = { category: string; segment: ProductSegment };

export class PanelistsRepository {
  private db = schema.from(ePurchasedItem);

  // Every purchase of every panelist, read through the TypeIndex.
  listPurchasedItems() {
    return this.db.listAll();
  }

  listInvoiceItems({
    panelistId,
    accessKey,
  }: Pick<PurchasedItem, "panelistId" | "accessKey">) {
    return this.db.query.byInvoice.all({ panelistId, accessKey });
  }

  listCategoryItems({ category }: Pick<ItemClassification, "category">) {
    return this.db.queryIndex.byCategory.all({ category });
  }

  listPanelistCategoryItems({
    panelistId,
    category,
  }: Pick<PurchasedItem, "panelistId"> & Pick<ItemClassification, "category">) {
    return this.db.queryIndex.byCategory.byPanelist.all({
      category,
      panelistId,
    });
  }

  listSegmentItems({ segment }: Pick<ItemClassification, "segment">) {
    return this.db.queryIndex.bySegment.all({ segment });
  }

  listPanelistSegmentItems({
    panelistId,
    segment,
  }: Pick<PurchasedItem, "panelistId"> & Pick<ItemClassification, "segment">) {
    return this.db.queryIndex.bySegment.byPanelist.all({ segment, panelistId });
  }

  // A plain put, so moving an invoice to another owner can be rerun.
  async saveItem(item: PurchasedItem) {
    await this.db.create(item);
  }

  async deleteItem(key: PurchasedItemKey) {
    await this.db.delete(key);
  }

  // `issuedAt` rebuilds the indexes' range key: an update only indexes what it receives.
  async setItemClassification({
    category,
    segment,
    issuedAt,
    ...key
  }: PurchasedItemKey & Pick<PurchasedItem, "issuedAt"> & ItemClassification) {
    await this.db.update({ ...key, values: { category, segment, issuedAt } });
  }
}
