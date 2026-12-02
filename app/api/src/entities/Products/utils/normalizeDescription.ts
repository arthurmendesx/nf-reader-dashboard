// The code generator and the embedding must see the same text. Abbreviations stay as printed.
export const normalizeDescription = (description: string) =>
  description
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
