import { schema } from "../../_database/index.js";
import { type Product, type ProductKey, eProduct } from "../schema/index.js";

export class ProductsRepository {
  private db = schema.from(eProduct);

  getProduct(key: ProductKey) {
    return this.db.get(key);
  }

  // The neighbours of an item arrive as a list of keys.
  getProducts(keys: ProductKey[]) {
    return keys.length ? this.db.batchGet({ keys }) : Promise.resolve([]);
  }

  async saveProduct(product: Product) {
    await this.db.create(product);
  }

  listProducts() {
    return this.db.listAll();
  }

  listRecentProducts(limit: number) {
    return this.db.list({ limit, retrieveOrder: "DESC" });
  }

  listReviewProducts(limit: number) {
    return this.db.queryIndex.byNeedsReview.custom({
      needsReview: true,
      limit,
    });
  }

  deleteProduct(key: ProductKey) {
    return this.db.delete(key);
  }
}
