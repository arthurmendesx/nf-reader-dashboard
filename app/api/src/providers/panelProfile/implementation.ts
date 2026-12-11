import { PanelistProfilesRepository } from "../../entities/Panelists/repositories/index.js";

import type { IPanelProfileProvider } from "./definition.js";

export class PanelProfileProvider implements IPanelProfileProvider {
  private profiles = new PanelistProfilesRepository();

  listProfiles() {
    return this.profiles.listProfiles();
  }
}
