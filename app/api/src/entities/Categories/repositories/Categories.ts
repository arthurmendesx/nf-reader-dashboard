import { schema } from "../../_database/index.js";
import {
  type CategoryMapping,
  type CategoryMappingKey,
  eCategoryMapping,
  eCategoryMappingDraft,
} from "../schema/index.js";

export class CategoriesRepository {
  private db = schema.from(eCategoryMapping);

  private drafts = schema.from(eCategoryMappingDraft);

  listMappings() {
    return this.db.listAll();
  }

  // A plain put: a reviewed correction overwrites the proposal for the same raw pair.
  async saveMapping(mapping: CategoryMapping) {
    await this.db.create(mapping);
  }

  listDrafts() {
    return this.drafts.listAll();
  }

  async saveDraft(mapping: CategoryMapping) {
    await this.drafts.create(mapping);
  }

  async deleteDraft(key: CategoryMappingKey) {
    await this.drafts.delete(key);
  }
}
