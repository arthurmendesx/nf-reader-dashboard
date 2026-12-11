import {
  GENDERS,
  type PanelistProfile,
  SEL_CODES,
  type SelCode,
} from "../entities/Panelists/index.js";

// Mock IDs live above every real panel ID (5 to 8 digits), so the two never collide.
export const FIRST_MOCK_ID = 900_000_001;

// Owners from before the mock panel: their receipts are reassigned by `mockPanel`.
export const LEGACY_MOCK_IDS = [1001, 1002, 1003, 1004, 1005];

// About this many receipts per mock panelist, so repeat purchases and history exist.
export const RECEIPTS_PER_PANELIST = 7;

// Flatter than the Brazilian ABEP split on purpose, so every class has buyers in the demo.
const SEL_WEIGHTS: Record<SelCode, number> = {
  A: 8,
  B1: 12,
  B2: 18,
  C1: 22,
  C2: 20,
  DE: 20,
};

// Deterministic per panelist: the same ID always gets the same profile.
const random = (seed: number) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const pickWeighted = <T extends string>(
  weights: [T, number][],
  roll: number,
) => {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let left = roll * total;

  return (
    weights.find(([, weight]) => (left -= weight) < 0)?.[0] ??
    weights.at(-1)![0]
  );
};

type MockProfileParams = {
  panelistId: number;
  residenceUf: string;
  // Store cities of that UF with their receipt counts: residence follows where people shop.
  cities: [string, number][];
  updatedAt: string;
};

export const toMockProfile = ({
  panelistId,
  residenceUf,
  cities,
  updatedAt,
}: MockProfileParams): PanelistProfile => {
  const roll = random(panelistId);

  return {
    panelistId,
    source: "mock",

    sel: pickWeighted(
      SEL_CODES.map((code) => [code, SEL_WEIGHTS[code]]),
      roll(),
    ),
    birthYear: 2026 - 18 - Math.floor(roll() * 50),
    gender: GENDERS[roll() < 0.52 ? 0 : 1],
    residenceUf,
    residenceCity: cities.length ? pickWeighted(cities, roll()) : null,

    updatedAt,
  };
};
