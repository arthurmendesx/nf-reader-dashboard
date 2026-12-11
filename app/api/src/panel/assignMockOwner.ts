import type { PanelistProfile } from "../entities/Panelists/index.js";

// About 1 in 10 receipts goes to someone from another UF (a trip), so the residence map and
// the store map really differ.
const TRAVEL_SHARE = 10;

// FNV-1a: a stable number from a string, the same on every run.
export const hashOf = (text: string) => {
  let hash = 0x811c9dc5;

  for (const char of text)
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;

  return hash;
};

export type OwnedReceipt = { accessKey: string; storeUf: string | null };

type AssignParams = {
  receipts: OwnedReceipt[];
  profiles: Pick<PanelistProfile, "panelistId" | "residenceUf">[];
  // Receipts each mock panelist already owns; updated as receipts are assigned.
  loads: Map<number, number>;
};

// Gives each receipt a mock owner: someone living in the store's UF, or, for the travel share
// (or a UF with nobody), someone from elsewhere. The least-loaded candidate wins, a hash of
// the key breaks ties. Never decided by products, brands or spend.
export const assignMockOwners = ({
  receipts,
  profiles,
  loads,
}: AssignParams) => {
  const owners = new Map<string, number>();

  // Key month first (positions 3-6), then the key: a stable order for the same input.
  const ordered = [...receipts].sort((a, b) =>
    `${a.accessKey.slice(2, 6)}${a.accessKey}`.localeCompare(
      `${b.accessKey.slice(2, 6)}${b.accessKey}`,
    ),
  );

  for (const { accessKey, storeUf } of ordered) {
    const locals = profiles.filter(
      ({ residenceUf }) => residenceUf === storeUf,
    );
    const isTrip = !locals.length || hashOf(accessKey) % TRAVEL_SHARE === 0;
    const candidates = isTrip
      ? profiles.filter(({ residenceUf }) => residenceUf !== storeUf)
      : locals;

    const [owner] = candidates
      .map(({ panelistId }) => ({
        panelistId,
        load: loads.get(panelistId) ?? 0,
        tiebreak: hashOf(`${accessKey}:${panelistId}`),
      }))
      .sort((a, b) => a.load - b.load || a.tiebreak - b.tiebreak);

    if (!owner) continue;

    owners.set(accessKey, owner.panelistId);
    loads.set(owner.panelistId, owner.load + 1);
  }

  return owners;
};
