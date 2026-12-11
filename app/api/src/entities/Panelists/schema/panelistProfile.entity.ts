import { schema } from "../../_database/index.js";
import type { Gender, SelCode } from "../demographics.js";

export const PROFILE_SOURCES = ["mock", "panel"] as const;

export type ProfileSource = (typeof PROFILE_SOURCES)[number];

// The panelist's current profile. Same partition as their purchases. Missing fields stay null
// and count as profile coverage, never as a guessed value.
export interface PanelistProfile {
  panelistId: number;
  source: ProfileSource;

  sel: SelCode | null;
  birthYear: number | null;
  gender: Gender | null;
  residenceUf: string | null;
  residenceCity: string | null;

  updatedAt: string;
}

export const ePanelistProfile = schema.createEntity<PanelistProfile>().as({
  type: "PANELIST_PROFILE",

  getPartitionKey: ["PANELIST", ".panelistId"],
  getRangeKey: ["#PROFILE"],
});
