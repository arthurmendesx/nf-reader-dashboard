import { describe, expect, it } from "vitest";

import {
  buildChecks,
  groupItems,
  normalizeInvoice,
  parseNumber,
} from "../src/steps/normalize.js";

import { loadFixtureData } from "./helpers.js";

describe("parseNumber", () => {
  it("accepts BR format and numbers, and rejects garbage", () => {
    expect(parseNumber("1.234,56")).toBe(1234.56);
    expect(parseNumber("3,0000")).toBe(3);
    expect(parseNumber(2.5)).toBe(2.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber(null)).toBeNull();
  });
});

describe("normalizeInvoice", () => {
  it("NFC-e (PR): key and date from informacoes_nota, normalized items", () => {
    const invoice = normalizeInvoice(loadFixtureData("nfce-pr.json"));

    expect(invoice.issuerCnpj).toBe("76189406002170");

    expect(invoice.responseKey).toBe(
      "41251176189406002170651130004078371002797668",
    );

    expect(invoice.issueDate).toBe("2025-11-29");
    expect(invoice.total).toBe(118.93);
    expect(invoice.isCanceled).toBe(false);

    expect(invoice.items[0]).toMatchObject({
      lineNumber: 1,
      code: "15989",
      description: "BANANA PRATA KG",
      quantity: 1.035,
      unit: "KG",
      unitPrice: 4.99,
      totalPrice: 5.16,
    });
  });

  it("CF-e SP: BR strings, key and date at the top level", () => {
    const invoice = normalizeInvoice(loadFixtureData("cfe-sp.json"));

    expect(invoice.responseKey).toBe(
      "35251121496296000153590008276317281106135200",
    );

    expect(invoice.issueDate).toBe("2025-11-28");
    expect(invoice.total).toBe(11.15);
    expect(invoice.isCanceled).toBeNull();

    expect(invoice.items[0]).toMatchObject({
      code: "305891",
      description: "STEAK PERDIGAO FRANGO 100G",
      quantity: 3,
      totalPrice: 5.07,
    });
  });

  it("CF-e CE: numeric values and a CNPJ without leading zero", () => {
    const invoice = normalizeInvoice(loadFixtureData("cfe-ce.json"));

    expect(invoice.issuerCnpj).toBe("04601165000846");
    expect(invoice.issueDate).toBe("2025-11-28");
    expect(invoice.total).toBe(117.9);

    expect(invoice.items[0]).toMatchObject({
      description: "LARANJA PERA kg",
      quantity: 0.7493,
      unitPrice: 3.59,
    });
  });

  // CF-e CE: the API response itself has items summing 146.32 and total 117.90 (no discount reported).
  // It is not a parser error: the check has to flag it.
  it.each([
    ["nfce-pr.json", true, 118.93],
    ["cfe-sp.json", true, 11.15],
    ["cfe-ce.json", false, 146.32],
  ] as const)(
    "%s: items sum x total (matches=%s, sum=%s)",
    (file, isMatching, itemsSum) => {
      const invoice = normalizeInvoice(loadFixtureData(file));

      const accessKey =
        invoice.responseKey || `00000${invoice.issuerCnpj}`.padEnd(44, "0");

      const checks = buildChecks(
        { ...invoice, accessKey },
        accessKey,
        null,
        undefined,
      );

      expect(checks.isItemsSumMatchingTotal).toBe(isMatching);
      expect(checks.itemsSum).toBe(itemsSum);
    },
  );

  it("does not use the payment method", () => {
    expect(
      JSON.stringify(normalizeInvoice(loadFixtureData("nfce-pr.json"))),
    ).not.toMatch(/pagamento|dinheiro/i);
  });
});

describe("buildChecks", () => {
  const invoice = {
    ...normalizeInvoice(loadFixtureData("nfce-pr.json")),
    accessKey: "41251176189406002170651130004078371002797668",
  };

  it("CNPJ, response key and LLM total", () => {
    const checks = buildChecks(
      invoice,
      invoice.accessKey,
      118.93,
      invoice.accessKey,
    );

    expect(checks).toMatchObject({
      isCnpjMatching: true,
      isResponseKeyMatching: true,
      isLlmTotalMatching: true,
      isLlmRereadKeyEqual: true,
    });
  });

  it("detects divergences", () => {
    const checks = buildChecks(
      invoice,
      invoice.accessKey.replace(/.$/, "0"),
      100,
      "0".repeat(44),
    );

    expect(checks).toMatchObject({
      isResponseKeyMatching: false,
      isLlmTotalMatching: false,
      isLlmRereadKeyEqual: false,
    });
  });
});

describe("groupItems", () => {
  it("sums quantity and value by code; without a code, groups by description", () => {
    const base = { unit: "UN", unitPrice: 1, ean: null, ncm: null };

    const groups = groupItems([
      {
        ...base,
        lineNumber: 1,
        code: "A",
        description: "X",
        quantity: 1,
        totalPrice: 1.1,
      },
      {
        ...base,
        lineNumber: 2,
        code: "A",
        description: "X",
        quantity: 2,
        totalPrice: 2.2,
      },
      {
        ...base,
        lineNumber: 3,
        code: null,
        description: "SEM",
        quantity: 1,
        totalPrice: 5,
      },
      {
        ...base,
        lineNumber: 4,
        code: null,
        description: "SEM",
        quantity: 1,
        totalPrice: 5,
      },
    ]);

    expect(groups).toEqual([
      {
        code: "A",
        description: "X",
        unit: "UN",
        lineCount: 2,
        quantity: 3,
        totalPrice: 3.3,
      },
      {
        code: null,
        description: "SEM",
        unit: "UN",
        lineCount: 2,
        quantity: 2,
        totalPrice: 10,
      },
    ]);
  });
});

// Synthetic fixtures (see "_fixture" in each file): documented format, not a real response.
describe("state formats (synthetic fixtures)", () => {
  it("full (sp/nfce, ce/nfce, *-completa): items with NCM and EAN, total in nfe", () => {
    const invoice = normalizeInvoice(loadFixtureData("nfce-sp-full.json"));

    expect(invoice).toMatchObject({
      issuerCnpj: "11222333000181",
      issuerName: "MERCADO EXEMPLO LTDA",
      issueDate: "2025-11-28",
      total: 45.8,
      isCanceled: false,
    });

    expect(invoice.responseKey).toBe(
      "35251111222333000181650010000000011000000019",
    );

    expect(invoice.items).toHaveLength(3);

    expect(invoice.items[0]).toMatchObject({
      code: "7891",
      description: "ARROZ TIPO 1 5KG",
      quantity: 1,
      unit: "UN",
      unitPrice: 28.9,
      totalPrice: 28.9,
      ean: "7891234567895",
      ncm: "10063021",
    });

    expect(invoice.items[2]).toMatchObject({
      quantity: 0.81,
      unit: "KG",
      totalPrice: 4,
    });

    expect(
      buildChecks(invoice, invoice.responseKey, 45.8, undefined),
    ).toMatchObject({
      isCnpjMatching: true,
      isResponseKeyMatching: true,
      isLlmTotalMatching: true,
      isItemsSumMatchingTotal: true,
    });
  });

  it("mg/nfce-resumida: produtos_servicos and valores, without code or NCM", () => {
    const invoice = normalizeInvoice(loadFixtureData("nfce-mg-summary.json"));

    expect(invoice).toMatchObject({
      issuerCnpj: "11222333000181",
      issuerName: "PADARIA EXEMPLO LTDA",
      issueDate: "2025-11-29",
      total: 22,
      isCanceled: false,
    });

    expect(
      invoice.items.map((item) => [
        item.description,
        item.quantity,
        item.totalPrice,
        item.code,
        item.ncm,
      ]),
    ).toEqual([
      ["PAO FRANCES KG", 0.65, 7.8, null, null],
      ["CAFE 250G", 1, 14.2, null, null],
    ]);

    expect(
      buildChecks(invoice, invoice.responseKey, null, undefined)
        .isItemsSumMatchingTotal,
    ).toBe(true);
  });

  it("rr/nfce: standard format, but the total comes in valor_pago", () => {
    const invoice = normalizeInvoice(loadFixtureData("nfce-rr-standard.json"));

    expect(invoice).toMatchObject({
      total: 10,
      issueDate: "2025-11-30",
      responseKey: "14251111222333000181650010000000031000000032",
    });

    expect(invoice.items[0]).toMatchObject({
      description: "AGUA 500ML",
      totalPrice: 10,
    });
  });
});
