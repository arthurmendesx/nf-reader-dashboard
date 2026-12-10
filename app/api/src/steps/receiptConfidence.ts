import type { ReceiptOutput } from "../providers/aiReceiptReader/utils.js";

import { isCnpjCheckDigitValid, isKeyCheckDigitValid } from "./validateKey.js";

type Check = "pass" | "fail" | "n/a";

const near = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(0.05, b * 0.01);

const MODEL_SCORE = { high: 1, medium: 0.6, low: 0.2 };

// Each check is evidence the transcription is right that does not depend on the model's own
// opinion: arithmetic that closes, check digits that hold, fields that are present.
const WEIGHTS = {
  itemsMatchTotal: 0.3,
  linesArithmetic: 0.15,
  cnpjCheckDigit: 0.15,
  accessKey: 0.1,
  dateValid: 0.05,
  fieldsComplete: 0.1,
  model: 0.15,
};

export const toCalendarDate = (text: string | null) => {
  const [year, month, day] =
    text
      ?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
      ?.slice(1)
      .map(Number) ?? [];

  if (!year) return null;

  const date = new Date(Date.UTC(year, month - 1, day));

  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? text
    : null;
};

export const scoreReceiptReading = (
  reading: ReceiptOutput,
  today = new Date(),
) => {
  const { items, total_paid, discount, issuer_cnpj, access_key, issue_date } =
    reading;

  const itemsSum = items.reduce(
    (sum, { total_price }) => sum + (total_price ?? 0),
    0,
  );

  const priced = items.filter(
    ({ quantity, unit_price, total_price }) =>
      quantity != null && unit_price != null && total_price != null,
  );

  const issueDate = toCalendarDate(issue_date);
  const issued = issueDate && new Date(`${issueDate}T12:00:00`);

  const fields = items.flatMap(({ description, quantity, total_price }) => [
    description,
    quantity,
    total_price,
  ]);

  const checks: Record<Exclude<keyof typeof WEIGHTS, "model">, Check> = {
    itemsMatchTotal:
      !items.length || total_paid == null
        ? "fail"
        : near(itemsSum - (discount ?? 0), total_paid) ||
            near(itemsSum, total_paid)
          ? "pass"
          : "fail",

    linesArithmetic: !priced.length
      ? "fail"
      : priced.every(({ quantity, unit_price, total_price }) =>
            near(quantity! * unit_price!, total_price!),
          )
        ? "pass"
        : "fail",

    cnpjCheckDigit:
      issuer_cnpj?.length === 14 && isCnpjCheckDigitValid(issuer_cnpj)
        ? "pass"
        : "fail",

    accessKey: !access_key
      ? "n/a"
      : access_key.length === 44 &&
          isKeyCheckDigitValid(access_key) &&
          (!issuer_cnpj || access_key.slice(6, 20) === issuer_cnpj)
        ? "pass"
        : "fail",

    dateValid: issued && issued <= today ? "pass" : "fail",

    fieldsComplete:
      fields.length &&
      fields.filter((value) => value == null).length / fields.length < 0.1
        ? "pass"
        : "fail",
  };

  const entries = Object.entries(WEIGHTS) as [keyof typeof WEIGHTS, number][];
  const counted = entries.filter(
    ([name]) => name === "model" || checks[name] !== "n/a",
  );
  const valueOf = (name: keyof typeof WEIGHTS) =>
    name === "model"
      ? MODEL_SCORE[reading.confidence]
      : Number(checks[name] === "pass");
  const weightSum = counted.reduce((sum, [, weight]) => sum + weight, 0);

  const score =
    counted.reduce((sum, [name, weight]) => sum + weight * valueOf(name), 0) /
    weightSum;

  return {
    score: Math.round(score * 100) / 100,
    level: score >= 0.8 ? "high" : score >= 0.55 ? "medium" : "low",
    itemsSum: Math.round(itemsSum * 100) / 100,
    checks,
  };
};
