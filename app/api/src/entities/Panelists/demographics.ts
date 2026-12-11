// Demographic vocabulary shared by the profile entity and the analytics contract. No imports,
// so the dashboard can read the contract's types through it.

// ABEP Critério Brasil, as stored; analytics groups B1+B2 and C1+C2.
export const SEL_CODES = ["A", "B1", "B2", "C1", "C2", "DE"] as const;

export const SEL_GROUPS = ["A", "B", "C", "DE"] as const;

export const GENDERS = ["F", "M"] as const;

export const AGE_BANDS = ["18-24", "25-34", "35-44", "45-54", "55+"] as const;

export const REGIONS = [
  "Norte",
  "Nordeste",
  "Centro-Oeste",
  "Sudeste",
  "Sul",
] as const;

export type SelCode = (typeof SEL_CODES)[number];
export type SelGroup = (typeof SEL_GROUPS)[number];
export type Gender = (typeof GENDERS)[number];
export type AgeBand = (typeof AGE_BANDS)[number];
export type Region = (typeof REGIONS)[number];

export const UFS_BY_REGION: Record<Region, string[]> = {
  Norte: ["AC", "AM", "AP", "PA", "RO", "RR", "TO"],
  Nordeste: ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MS", "MT"],
  Sudeste: ["ES", "MG", "RJ", "SP"],
  Sul: ["PR", "RS", "SC"],
};

export const toSelGroup = (sel: SelCode): SelGroup =>
  sel === "DE" ? sel : (sel[0] as SelGroup);

// Age at the reference year, so the band can be re-cut without touching the stored profile.
export const toAgeBand = (
  birthYear: number,
  referenceYear: number,
): AgeBand | null => {
  const age = referenceYear - birthYear;

  if (age < 18) return null;
  if (age >= 55) return "55+";

  return AGE_BANDS.find((band) => age <= Number(band.split("-")[1])) ?? null;
};
