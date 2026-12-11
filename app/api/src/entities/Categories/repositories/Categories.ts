import { schema } from "../../_database/index.js";
import {
  type CategoryMapping,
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

  // A plain put, so drafting again overwrites the previous draft for the same raw pair.
  async saveDraft(mapping: CategoryMapping) {
    await this.drafts.create(mapping);
  }
}
