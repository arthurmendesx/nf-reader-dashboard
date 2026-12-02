import { describe, expect, it } from "vitest";

import { validateKey } from "../src/steps/validateKey.js";

import { loadGroundTruth } from "./helpers.js";

const qrKeys = Object.values(loadGroundTruth())
  .filter((reading) => reading.qr_lido && reading.chave)
  .map((reading) => reading.chave as string);

const today = new Date("2026-11-24");

describe("validateKey", () => {
  it("the 112 ground truth keys pass", () => {
    expect(qrKeys).toHaveLength(112);

    const rejected = qrKeys
      .map((key) => [key, validateKey(key, { today })] as const)
      .filter(([, validation]) => !validation.ok);

    expect(rejected).toEqual([]);
  });

  it("model 66 is rejected", () => {
    const key = qrKeys.find((item) => item.slice(20, 22) === "65") as string;

    expect(
      validateKey(key.slice(0, 20) + "66" + key.slice(22), { today }),
    ).toEqual({ ok: false, reason: "model_not_accepted_66" });
  });

  it("an altered check digit is rejected", () => {
    const key = qrKeys[0];
    const altered = key.slice(0, 43) + String((Number(key[43]) + 1) % 10);

    expect(validateKey(altered, { today })).toEqual({
      ok: false,
      reason: "invalid_key_check_digit",
    });
  });

  it("exact rejection reasons", () => {
    const key = qrKeys[0];

    expect(validateKey(null)).toEqual({ ok: false, reason: "null_key" });

    expect(validateKey(key.slice(1))).toEqual({
      ok: false,
      reason: "length_not_44",
    });

    expect(validateKey("99" + key.slice(2))).toEqual({
      ok: false,
      reason: "invalid_state_code",
    });

    expect(validateKey(key.slice(0, 4) + "13" + key.slice(6))).toEqual({
      ok: false,
      reason: "invalid_month",
    });

    expect(validateKey(key, { today: new Date("2020-01-01") })).toEqual({
      ok: false,
      reason: "future_date",
    });
  });

  it("has no age limit", () => {
    expect(validateKey(qrKeys[0], { today: new Date("2040-01-01") }).ok).toBe(
      true,
    );
  });
});
