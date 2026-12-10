export type Validation = { ok: true } | { ok: false; reason: string };

const VALID_STATE_CODES = new Set([
  ...[11, 12, 13, 14, 15, 16, 17],
  ...[21, 22, 23, 24, 25, 26, 27, 28, 29],
  ...[31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53],
]);

export const isCnpjCheckDigitValid = (cnpj: string) => {
  if (!/^\d+$/.test(cnpj)) return true; // alphanumeric CNPJ: not rejected
  if (cnpj.length !== 14 || new Set(cnpj).size === 1) return false;

  const checkDigit = (base: string, weights: number[]) => {
    const remainder =
      base
        .split("")
        .reduce((sum, digit, i) => sum + Number(digit) * weights[i], 0) % 11;

    return remainder < 2 ? 0 : 11 - remainder;
  };

  const firstWeights = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const first = checkDigit(cnpj.slice(0, 12), firstWeights);
  const second = checkDigit(cnpj.slice(0, 12) + first, [6, ...firstWeights]);

  return cnpj.slice(12) === `${first}${second}`;
};

export const isKeyCheckDigitValid = (accessKey: string) => {
  if (!/^\d{44}$/.test(accessKey)) return false;

  let weight = 2;
  let total = 0;

  for (let i = 42; i >= 0; i--) {
    total += Number(accessKey[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }

  const remainder = total % 11;

  return (remainder <= 1 ? 0 : 11 - remainder) === Number(accessKey[43]);
};

type Options = { today?: Date; models?: readonly string[] };

export const validateKey = (
  rawKey: string | null | undefined,
  { today = new Date(), models = ["59", "65"] }: Options = {},
): Validation => {
  const fail = (reason: string): Validation => ({ ok: false, reason });

  if (rawKey == null) return fail("null_key");

  const key = String(rawKey).replace(/[\s.\-]/g, "");

  if (key.length !== 44) return fail("length_not_44");

  if (!/^\d+$/.test(key) && !/^[0-9A-Za-z]{14}$/.test(key.slice(6, 20)))
    return fail("invalid_characters");

  if (!/^\d+$/.test(key.slice(0, 6) + key.slice(20)))
    return fail("invalid_characters");

  if (!VALID_STATE_CODES.has(Number(key.slice(0, 2))))
    return fail("invalid_state_code");

  const year = 2000 + Number(key.slice(2, 4));
  const month = Number(key.slice(4, 6));

  if (month < 1 || month > 12) return fail("invalid_month");

  if (year * 100 + month > today.getFullYear() * 100 + today.getMonth() + 1)
    return fail("future_date");

  if (!isCnpjCheckDigitValid(key.slice(6, 20)))
    return fail("invalid_cnpj_check_digit");

  const model = key.slice(20, 22);

  if (!models.includes(model)) return fail(`model_not_accepted_${model}`);

  if (model === "65" && !"19".includes(key[34]))
    return fail("invalid_emission_type"); // in SAT CF-e position 35 is not tpEmis

  if (!isKeyCheckDigitValid(key)) return fail("invalid_key_check_digit");

  return { ok: true };
};

export const parseAccessKey = (text: string) =>
  text.match(/(?<!\d)\d{44}(?!\d)/)?.[0] ?? null;
