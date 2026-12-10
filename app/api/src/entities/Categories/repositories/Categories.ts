import { schema } from "../../_database/index.js";
import { type CategoryMapping, eCategoryMapping } from "../schema/index.js";

export class CategoriesRepository {
  private db = schema.from(eCategoryMapping);

  listMappings() {
    return this.db.listAll();
  }

  // A plain put: a reviewed correction overwrites the proposal for the same raw pair.
  async saveMapping(mapping: CategoryMapping) {
    await this.db.create(mapping);
  }
}
