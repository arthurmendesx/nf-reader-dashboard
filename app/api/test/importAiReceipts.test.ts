import { describe, expect, it, vi } from "vitest";

import type { ReceiptReading } from "../src/providers/aiReceiptReader/index.js";
import {
  importAiReceipt,
  resolveAccessKey,
} from "../src/triage/importAiReceipts.js";

const KEY_A = "41261176189406002170650010000001231123456783";
const KEY_B = "41261176189406002170650010000004561123456780";

const reading = (overrides: Partial<ReceiptReading> = {}) =>
  ({
    document_type: "nfce",
    issuer_name: "LOJA TESTE",
    issuer_cnpj: "76189406002170",
    issue_date: "2026-11-20",
    access_key: null,
    items: [
      {
        description: "ARROZ 5KG",
        quantity: 1,
        unit: "UN",
        unit_price: 25.9,
        total_price: 25.9,
      },
    ],
    discount: null,
    total_paid: 25.9,
    confidence: "high",
    notes: null,
    ...overrides,
  }) as ReceiptReading;

const fakeDeps = () => {
  const invoices = new Map<
    string,
    { panelistId: number; aiReading: { invoice: object } }
  >();
  const items = new Map<string, { category: string | null }[]>();

  return {
    invoices,
    items,
    deps: {
      InvoicesRepository: {
        getInvoice: vi.fn(async (accessKey: string) => invoices.get(accessKey)),
        deleteInvoice: vi.fn(async (accessKey: string) => {
          invoices.delete(accessKey);
        }),
        redeem: vi.fn(
          async ({ accessKey, panelistId, aiReading, items: redeemed }) => {
            invoices.set(accessKey, { panelistId, aiReading });
            items.set(
              accessKey,
              redeemed.map(() => ({ category: null })),
            );
          },
        ),
      },
      PanelistsRepository: {
        listInvoiceItems: vi.fn(
          async ({ accessKey }) => items.get(accessKey) ?? [],
        ),
      },
      CompaniesRepository: {
        getCompany: vi.fn(async () => ({ city: "CURITIBA" })),
        saveCompany: vi.fn(),
      },
      BrasilApiProvider: { lookup: vi.fn() },
      classify: vi.fn(async ({ accessKey }: { accessKey: string }) => {
        items.set(
          accessKey,
          (items.get(accessKey) ?? []).map(() => ({ category: "arroz" })),
        );
      }),
    },
  };
};

const entry = (file = { reading: reading(), confidence: { score: 0.9 } }) => ({
  image: "img-1",
  accessKey: KEY_A,
  panelistId: 1001,
  file,
});

describe("resolveAccessKey", () => {
  it("flags a legible transcribed key that differs from the triage key", () => {
    expect(resolveAccessKey(KEY_A, reading({ access_key: KEY_B }))).toEqual({
      error: "key_mismatch",
    });
  });

  it("keeps the triage key when the transcribed one is illegible", () => {
    expect(resolveAccessKey(KEY_A, reading({ access_key: null }))).toEqual({
      accessKey: KEY_A,
    });
    expect(
      resolveAccessKey(
        KEY_A,
        reading({ access_key: `${KEY_B.slice(0, 43)}9` }),
      ),
    ).toEqual({
      accessKey: KEY_A,
    });
  });

  it("rejects an invalid triage key", () => {
    expect(
      resolveAccessKey(`${KEY_A.slice(0, 43)}0`, reading()),
    ).toHaveProperty("error");
  });
});

describe("importAiReceipt", () => {
  it("finishes the classification on a rerun after a crash right after redeem", async () => {
    const { deps, invoices } = fakeDeps();
    deps.classify.mockRejectedValueOnce(new Error("model down"));

    await expect(importAiReceipt(entry(), deps as never)).rejects.toThrow(
      "model down",
    );
    expect(await importAiReceipt(entry(), deps as never)).toBe("classified");
    expect(await importAiReceipt(entry(), deps as never)).toBe("skipped");

    expect(deps.InvoicesRepository.redeem).toHaveBeenCalledTimes(1);
    expect(deps.classify).toHaveBeenCalledTimes(2);
    expect(invoices.size).toBe(1);
  });

  it("stores an impossible date as unknown", async () => {
    const { deps, invoices } = fakeDeps();

    await importAiReceipt(
      entry({
        reading: reading({ issue_date: "2026-02-30" }),
        confidence: { score: 0.5 },
      }),
      deps as never,
    );

    expect(invoices.get(KEY_A)?.aiReading.invoice).toHaveProperty(
      "issueDate",
      "",
    );
  });

  it("does not import a reading with no items", async () => {
    const { deps, invoices } = fakeDeps();

    expect(
      await importAiReceipt(
        entry({ reading: reading({ items: [] }), confidence: { score: 0.45 } }),
        deps as never,
      ),
    ).toBe("noItems");
    expect(invoices.size).toBe(0);
  });

  it("refills an invoice redeemed with no items, keeping its owner", async () => {
    const { deps, invoices } = fakeDeps();
    invoices.set(KEY_A, {
      panelistId: 900_000_007,
      aiReading: { invoice: {} },
    });

    expect(await importAiReceipt(entry(), deps as never)).toBe("refilled");

    expect(deps.InvoicesRepository.deleteInvoice).toHaveBeenCalledWith(KEY_A);
    expect(invoices.get(KEY_A)?.panelistId).toBe(900_000_007);
    expect(deps.classify).toHaveBeenCalledWith({
      panelistId: 900_000_007,
      accessKey: KEY_A,
    });
  });
});
