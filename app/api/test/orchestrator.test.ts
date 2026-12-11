import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type BatchOptions,
  type Deps,
  runBatch,
} from "../src/orchestrator/index.js";
import { createInvoiceStore } from "../src/store/invoices.js";
import { createQueriedKeys } from "../src/store/queriedKeys.js";
import { type BrasilApi, type Invoice, newInvoice } from "../src/types.js";

// synthetic keys (phase A skips validation for invoices already 'validated'; routing only looks at state and model)
const accessKey = (stateCode: string, n: number, model = "65") =>
  `${stateCode}2511${String(n).padStart(14, "0")}${model}${"1".repeat(22)}`.slice(
    0,
    44,
  );

const company: BrasilApi = {
  status: 200,
  razao_social: "LOJA",
  cnae_fiscal: 4711302,
  descricao_situacao_cadastral: "ATIVA",
  uf: "PR",
};

const seed = (
  invoices: ReturnType<typeof createInvoiceStore>,
  keys: string[],
) =>
  invoices.saveMany(
    keys.map(
      (key, i) =>
        ({
          ...newInvoice(`img${i}.jpg`, `h${i}`),
          status: "validated",
          accessKey: key,
          keySource: "qr",
          model: key.slice(20, 22),
          service: "x",
          qr: { wasRead: true, method: "original" },
        }) satisfies Invoice,
    ),
  );

const infosimplesResponse = (code: number, billable = true) => ({
  response: {
    code,
    code_message: `m${code}`,
    header: { billable, price: "0.26" },
    data: [{ consumidor: { cpf: "1" }, produtos: [{ descricao: "ITEM" }] }],
  },
  attempts: 1,
});

const emptyResponse = () => ({
  response: {
    code: 200,
    code_message: "m200",
    header: { billable: true, price: "0.26" },
    data: [{ produtos: [] }],
  },
  attempts: 1,
});

type TestDeps = Deps & {
  infosimples: { query: ReturnType<typeof vi.fn> };
  brasilApi: {
    lookup: ReturnType<typeof vi.fn>;
    getCached: ReturnType<typeof vi.fn>;
  };
};

let dir: string;

let deps: TestDeps;

const options = (overrides: Partial<BatchOptions> = {}): BatchOptions => ({
  batchSize: 10,
  dryRun: false,
  onlyWithoutQr: false,
  withBrasilApi: false,
  maxLlmCalls: 0,
  concurrency: 1,
  shouldIngest: false,
  ...overrides,
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pipeline-"));

  deps = {
    invoices: createInvoiceStore(join(dir, "invoices.json")),
    queriedKeys: createQueriedKeys(join(dir, "queried.jsonl")),
    brasilApi: {
      lookup: vi.fn(async () => ({ info: company, fromCache: true })),
      getCached: vi.fn(async () => company),
    } as never,
    infosimples: {
      query: vi.fn(async () => infosimplesResponse(200)),
    } as never,
    rawDir: join(dir, "raw"),
  };
});

const run = (overrides: Partial<BatchOptions> = {}) =>
  runBatch(options(overrides), deps, "t");

const invoiceAt = (i: number) => deps.invoices.get(`img${i}.jpg`) as Invoice;

describe("orchestrator", () => {
  it("404 on BrasilAPI skips the invoice without calling Infosimples", async () => {
    seed(deps.invoices, [accessKey("41", 1), accessKey("41", 2)]);

    deps.brasilApi.lookup.mockResolvedValueOnce({
      info: { status: 404 },
      fromCache: false,
    });

    await run();

    expect(invoiceAt(0)).toMatchObject({
      status: "skipped",
      skipReason: "cnpj_not_found",
    });

    expect(deps.infosimples.query).toHaveBeenCalledTimes(1);
  });

  it("a registration other than ATIVA only raises an alert; a network error goes on to Infosimples", async () => {
    seed(deps.invoices, [accessKey("41", 1), accessKey("41", 2)]);

    deps.brasilApi.lookup
      .mockResolvedValueOnce({
        info: { ...company, descricao_situacao_cadastral: "BAIXADA" },
        fromCache: false,
      })
      .mockResolvedValueOnce({
        info: { status: "network_error" },
        fromCache: false,
      });

    await run();

    expect(invoiceAt(0)).toMatchObject({
      status: expect.stringMatching(/queried|normalized/),
      cnpjAlert: "status_BAIXADA",
    });

    expect(invoiceAt(1).status).toMatch(/queried|normalized/);
    expect(deps.infosimples.query).toHaveBeenCalledTimes(2);
  });

  it("an already queried key is never queried again", async () => {
    const key = accessKey("41", 1);

    deps.queriedKeys.register({
      accessKey: key,
      service: "x",
      code: 200,
      billable: true,
      price: 0.26,
      image: "old.jpg",
      timestamp: "",
    });

    seed(deps.invoices, [key]);
    await run();
    expect(deps.infosimples.query).not.toHaveBeenCalled();
    expect(invoiceAt(0).status).toBe("validated"); // does not count for the batch; phase A drops it on the next read
  });

  it("registers the query and a second run does not repeat it", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);
    await run();
    await run();
    expect(deps.infosimples.query).toHaveBeenCalledTimes(1);
    expect(deps.queriedKeys.has(accessKey("41", 1))).toBe(true);
  });

  it("606 blocks the other invoices of the same state, but not those of another state", async () => {
    seed(deps.invoices, [
      accessKey("41", 1),
      accessKey("41", 2),
      accessKey("31", 3),
    ]);

    deps.infosimples.query.mockResolvedValueOnce(infosimplesResponse(606));
    await run();
    expect(invoiceAt(0).infosimples?.code).toBe(606);

    expect(invoiceAt(1)).toMatchObject({
      status: "skipped",
      skipReason: "state_requires_login",
    });

    expect(invoiceAt(2).status).toMatch(/queried|normalized/);
    expect(deps.infosimples.query).toHaveBeenCalledTimes(2);
  });

  it("601 stops the batch: the rest stay ready, without a query", async () => {
    seed(deps.invoices, [
      accessKey("41", 1),
      accessKey("41", 2),
      accessKey("41", 3),
    ]);

    deps.infosimples.query.mockResolvedValueOnce(
      infosimplesResponse(601, false),
    );

    const result = await run();

    expect(result.stopReason).toMatch(/601/);
    expect(deps.infosimples.query).toHaveBeenCalledTimes(1);

    expect([invoiceAt(1).status, invoiceAt(2).status]).toEqual([
      "ready",
      "ready",
    ]);
  });

  it("the budget stops the batch when the estimated spend reaches the value", async () => {
    seed(deps.invoices, [
      accessKey("41", 1),
      accessKey("41", 2),
      accessKey("41", 3),
      accessKey("41", 4),
    ]);

    const result = await run({ budget: 0.5 });

    expect(deps.infosimples.query).toHaveBeenCalledTimes(2); // 0.26 + 0.26 >= 0.50
    expect(result.stopReason).toMatch(/budget/);
    expect(invoiceAt(3).status).toBe("ready");
  });

  it("dryRun does not call Infosimples and only uses the BrasilAPI cache", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);

    const result = await run({ dryRun: true });

    expect(deps.infosimples.query).not.toHaveBeenCalled();
    expect(deps.brasilApi.lookup).not.toHaveBeenCalled();
    expect(invoiceAt(0).status).toBe("ready");
    expect(result.invoices).toHaveLength(1);
  });

  it("dryRun with BrasilAPI outside the cache leaves the invoice pending", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);
    deps.brasilApi.getCached.mockResolvedValueOnce(null);

    const result = await run({ dryRun: true });

    expect(result.pendingBrasilApiImages).toEqual(["img0.jpg"]);
    expect(invoiceAt(0).status).toBe("validated");
  });

  it("the saved raw has no consumer data", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);
    await run();
    expect(invoiceAt(0).hasCpf).toBe(true);
    expect(readdirSync(join(dir, "raw"))).toHaveLength(1);
  });

  it("an empty 200 is not saved for replay and the invoice stays ready for a retry", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);
    deps.infosimples.query.mockResolvedValueOnce(emptyResponse());

    await run();

    expect(deps.infosimples.query).toHaveBeenCalledTimes(1);
    expect(invoiceAt(0).status).toBe("ready");
    expect(existsSync(join(dir, "raw"))).toBe(false);
  });

  it("--images uses only the listed invoices, in the given order, and reports the ones already processed", async () => {
    seed(deps.invoices, [
      accessKey("41", 1),
      accessKey("41", 2),
      accessKey("41", 3),
    ]);

    deps.invoices.save({ ...invoiceAt(2), status: "normalized" });

    const result = await run({
      images: ["img2.jpg", "img1.jpg", "img0.jpg"],
      batchSize: 3,
    });

    expect(result.invoices.map((invoice) => invoice.image)).toEqual([
      "img1.jpg",
      "img0.jpg",
    ]);

    expect(result.discarded.map((invoice) => invoice.image)).toEqual([
      "img2.jpg",
    ]);

    expect(deps.infosimples.query).toHaveBeenCalledTimes(2);

    await expect(run({ images: ["does_not_exist.jpg"] })).rejects.toThrow(
      /does_not_exist/,
    );
  });

  it("--prioritizeNonSupermarket puts CNAEs outside 4711/4712 first, keeping the order", async () => {
    seed(deps.invoices, [
      accessKey("41", 1),
      accessKey("41", 2),
      accessKey("41", 3),
      accessKey("41", 4),
    ]);

    const cnaes = [4711302, 4712100, 4771701, 5611203];

    deps.brasilApi.lookup.mockImplementation(async (cnpj: string) => ({
      info: { ...company, cnae_fiscal: cnaes[Number(cnpj.slice(-1)) - 1] },
      fromCache: false,
    }));

    const result = await run({
      batchSize: 2,
      shouldPrioritizeNonSupermarket: true,
      dryRun: true,
      withBrasilApi: true,
    });

    expect(result.invoices.map((invoice) => invoice.image)).toEqual([
      "img2.jpg",
      "img3.jpg",
    ]);
  });

  describe("fallback to the unified service", () => {
    it.each([609, 617, 618])(
      "code %i (unbilled) on the state service: tries the unified one once",
      async (code) => {
        seed(deps.invoices, [accessKey("41", 1)]);

        deps.infosimples.query
          .mockResolvedValueOnce(infosimplesResponse(code, false))
          .mockResolvedValueOnce(infosimplesResponse(200));

        await run();

        expect(
          deps.infosimples.query.mock.calls.map((call) => call[0]),
        ).toEqual(["sefaz/pr/nfce", "sefaz/nfce"]);

        expect(invoiceAt(0).service).toBe("sefaz/nfce");

        expect(
          invoiceAt(0).calls.map((call) => [
            call.service,
            call.code,
            call.billable,
          ]),
        ).toEqual([
          ["sefaz/pr/nfce", code, false],
          ["sefaz/nfce", 200, true],
        ]);
      },
    );

    it.each([200, 606, 607, 611, 612, 620])(
      "billed code %i never falls back",
      async (code) => {
        seed(deps.invoices, [accessKey("41", 1)]);

        deps.infosimples.query.mockResolvedValueOnce(
          infosimplesResponse(code, true),
        );

        await run();
        expect(deps.infosimples.query).toHaveBeenCalledTimes(1);
      },
    );

    it("no fallback when the first call was already the CF-e service", async () => {
      seed(deps.invoices, [accessKey("35", 1, "59")]);
      deps.infosimples.query.mockResolvedValue(infosimplesResponse(609, false));
      await run();
      expect(deps.infosimples.query).toHaveBeenCalledTimes(1);
    });

    it("both unbilled: the invoice goes back to ready and stays out of the dedup", async () => {
      seed(deps.invoices, [accessKey("41", 1)]);
      deps.infosimples.query.mockResolvedValue(infosimplesResponse(609, false));
      await run();
      expect(deps.infosimples.query).toHaveBeenCalledTimes(2);
      expect(invoiceAt(0).status).toBe("ready");
      expect(deps.queriedKeys.has(accessKey("41", 1))).toBe(false);
      await run(); // can try again in the next batch
      expect(deps.infosimples.query).toHaveBeenCalledTimes(4);
    });

    it("DF is skipped with state_requires_login, without a call", async () => {
      seed(deps.invoices, [accessKey("53", 1)]);
      await run();
      expect(deps.infosimples.query).not.toHaveBeenCalled();

      expect(invoiceAt(0)).toMatchObject({
        status: "skipped",
        skipReason: "state_requires_login",
      });
    });
  });

  it("resuming a validated invoice with an old service re-routes it to the state service", async () => {
    seed(deps.invoices, [accessKey("29", 1)]); // seed writes service 'x'
    await run({ dryRun: true });
    expect(invoiceAt(0).service).toBe("sefaz/ba/nfce-completa");
  });

  it("a stored BrasilAPI 403/429 is queried again; only 200 and 404 are final", async () => {
    seed(deps.invoices, [accessKey("41", 1)]);
    deps.invoices.save({ ...invoiceAt(0), brasilApi: { status: 403 } });
    await run({ dryRun: true, withBrasilApi: true });
    expect(deps.brasilApi.lookup).toHaveBeenCalledTimes(1);
    expect(invoiceAt(0).brasilApi?.status).toBe(200);
  });
});
