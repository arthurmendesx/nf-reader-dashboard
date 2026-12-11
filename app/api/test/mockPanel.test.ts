import { describe, expect, it } from "vitest";

import { assignMockOwners } from "../src/panel/assignMockOwner.js";
import { FIRST_MOCK_ID, toMockProfile } from "../src/panel/mockProfiles.js";

// cUF 35 = SP, 33 = RJ; the rest of the key only needs to vary.
const keyOf = (cuf: string, n: number) =>
  `${cuf}2611${String(n).padStart(40, "0")}`;

const profiles = [
  { panelistId: FIRST_MOCK_ID, residenceUf: "SP" },
  { panelistId: FIRST_MOCK_ID + 1, residenceUf: "SP" },
  { panelistId: FIRST_MOCK_ID + 2, residenceUf: "RJ" },
];

const receipts = Array.from({ length: 200 }, (_, n) => ({
  accessKey: keyOf("35", n),
  storeUf: "SP",
}));

describe("assignMockOwners", () => {
  it("gives the same owners for the same input", () => {
    const first = assignMockOwners({ receipts, profiles, loads: new Map() });
    const second = assignMockOwners({ receipts, profiles, loads: new Map() });

    expect([...first]).toEqual([...second]);
  });

  it("keeps about 90% of receipts in the store's UF and balances the load", () => {
    const loads = new Map<number, number>();
    const owners = assignMockOwners({ receipts, profiles, loads });
    const trips = [...owners.values()].filter(
      (owner) => owner === FIRST_MOCK_ID + 2,
    );

    expect(owners.size).toBe(200);
    expect(trips.length).toBeGreaterThan(5);
    expect(trips.length).toBeLessThan(40);
    expect(
      Math.abs(loads.get(FIRST_MOCK_ID)! - loads.get(FIRST_MOCK_ID + 1)!),
    ).toBeLessThanOrEqual(1);
  });

  it("sends a receipt from a UF with no residents to someone else", () => {
    const owners = assignMockOwners({
      receipts: [{ accessKey: keyOf("31", 1), storeUf: "MG" }],
      profiles,
      loads: new Map(),
    });

    expect(owners.size).toBe(1);
  });
});

describe("toMockProfile", () => {
  it("is deterministic per panelist and adult", () => {
    const params = {
      panelistId: FIRST_MOCK_ID,
      residenceUf: "SP",
      cities: [["SAO PAULO", 3]] as [string, number][],
      updatedAt: "2026-12-11T00:00:00Z",
    };
    const profile = toMockProfile(params);

    expect(toMockProfile(params)).toEqual(profile);
    expect(2026 - profile.birthYear!).toBeGreaterThanOrEqual(18);
    expect(profile.residenceCity).toBe("SAO PAULO");
  });
});
