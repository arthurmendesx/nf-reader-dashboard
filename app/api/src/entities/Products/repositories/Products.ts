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

  // Overwrites: classifying a product again replaces its previous result.
  async saveProduct(product: Product) {
    await this.db.create(product);
  }

  listProducts() {
    return this.db.listAll();
  }

  deleteProduct(key: ProductKey) {
    return this.db.delete(key);
  }
}
