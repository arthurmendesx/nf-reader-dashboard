import { schema } from "../../_database/index.js";
import { type PanelistProfile, ePanelistProfile } from "../schema/index.js";

export class PanelistProfilesRepository {
  private db = schema.from(ePanelistProfile);

  listProfiles() {
    return this.db.listAll();
  }

  // A plain put: the mock seed only adds profiles, the panel sync overwrites with fresh data.
  async saveProfile(profile: PanelistProfile) {
    await this.db.create(profile);
  }
}
