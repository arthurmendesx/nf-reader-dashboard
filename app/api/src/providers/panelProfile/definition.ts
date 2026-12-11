import type { PanelistProfile } from "../../entities/Panelists/index.js";

// Where demographics come from. The demo reads the mock profiles stored in DynamoDB; the real
// panel gets its own implementation with the same interface, swapped in the injector.
export interface IPanelProfileProvider {
  listProfiles(): Promise<PanelistProfile[]>;
}
