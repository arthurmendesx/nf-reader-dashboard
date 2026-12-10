import { describe, expect, it } from "vitest";

import type { ReceiptOutput } from "../src/providers/aiReceiptReader/utils.js";
import { scoreReceiptReading } from "../src/steps/receiptConfidence.js";

const reading = (overrides: Partial<ReceiptOutput> = {}): ReceiptOutput => ({
  document_type: "nfce",
  issuer_name: "LOJA TESTE",
  issuer_cnpj: "76189406002170",
  issue_date: "2026-11-20",
  access_key: null,
  items: [
    { description: "ARROZ 5KG", quantity: 1, unit: "UN", unit_price: 25.9, total_price: 25.9 },
    { description: "LEITE 1L", quantity: 2, unit: "UN", unit_price: 4.5, total_price: 9 },
  ],
  discount: 0.9,
  total_paid: 34,
  confidence: "high",
  notes: null,
  ...overrides,
});

const today = new Date("2026-12-10");

describe("scoreReceiptReading", () => {
  it("is high when the sums close, the CNPJ holds and the model is sure", () => {
    const { level, checks } = scoreReceiptReading(reading(), today);

    expect(level).toBe("high");
    expect(checks.itemsMatchTotal).toBe("pass");
    expect(checks.accessKey).toBe("n/a");
  });

  it("drops when the items do not add up to the total", () => {
    const { score, checks } = scoreReceiptReading(reading({ total_paid: 80 }), today);

    expect(checks.itemsMatchTotal).toBe("fail");
    expect(score).toBeLessThan(scoreReceiptReading(reading(), today).score);
  });

  it("fails the date check for a day that does not exist", () => {
    const { checks, score } = scoreReceiptReading(reading({ issue_date: "2026-02-30" }), today);

    expect(checks.dateValid).toBe("fail");
    expect(score).toBeLessThan(1);
  });

  it("is low with no items, an invalid CNPJ and an unsure model", () => {
    const { level } = scoreReceiptReading(
      reading({ items: [], issuer_cnpj: "11111111111111", confidence: "low" }),
      today,
    );

    expect(level).toBe("low");
  });
});
