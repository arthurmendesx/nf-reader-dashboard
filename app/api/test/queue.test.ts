import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

// The billing history is a real file (data/queried_keys.jsonl): tests must not write to it.
vi.mock("../src/store/queriedKeys.js", () => ({
  createQueriedKeys: () => ({
    has: () => false,
    total: () => 0,
    register: () => {},
  }),
}));

import { FetchInvoice } from "../src/handlers/queue/pipeline/actions/invoices/fetchInvoice.js";
import { ValidateReceipt } from "../src/handlers/queue/pipeline/actions/invoices/validateReceipt.js";
import { PipelineHandler } from "../src/handlers/queue/pipeline/handler.js";
import {
  type AsyncEvent,
  AsyncProvider,
  type GetAsyncEventPayload,
} from "../src/providers/async/index.js";
import {
  InfosimplesReplayProvider,
  NOT_REPLAYED_CODE,
} from "../src/providers/infosimples/index.js";

const ACCESS_KEY = "41251176189406002170651130004078371002797668"; // test/fixtures/nfce-pr.json
const QR_TEXT = `https://www.fazenda.pr.gov.br/nfce/qrcode?p=${ACCESS_KEY}|2|1|1|ABCDEF`;

const fakeQueue = () => ({ sendMessage: vi.fn(async () => {}) });

const fakeSubmissions = () => ({
  updateSubmission: vi.fn(async () => {}),
  failSubmission: vi.fn(async () => {}),
});

const fakeAsync = () => ({ dispatch: vi.fn(async () => {}) });

const eventParams = <Event extends AsyncEvent>(
  event: Event,
  payload: GetAsyncEventPayload<Event>,
) => ({
  event,
  payload,
  id: "message-1",
  timestamp: "2026-11-27T00:00:00.000Z",
  tries: 1,
});

describe("AsyncProvider", () => {
  it("sends the event, its payload and an id to the event's queue", async () => {
    const queueProvider = fakeQueue();
    const provider = new AsyncProvider({ queueProvider });

    await provider.dispatch({
      event: "CHECK_COMPANY",
      payload: { submissionId: "s1", panelistId: 1001, accessKey: ACCESS_KEY },
    });

    expect(queueProvider.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        target: "pipeline",
        data: expect.objectContaining({
          event: "CHECK_COMPANY",
          payload: {
            submissionId: "s1",
            panelistId: 1001,
            accessKey: ACCESS_KEY,
          },
          id: expect.any(String),
        }),
      }),
    );
  });

  it("parses a known event and drops fields outside its schema", () => {
    const provider = new AsyncProvider({ queueProvider: fakeQueue() });

    const parsed = provider.parseMessage(
      JSON.stringify({
        event: "VALIDATE_RECEIPT",
        payload: {
          submissionId: "s1",
          panelistId: 1001,
          qrText: QR_TEXT,
          extra: 1,
        },
        id: "m1",
        timestamp: "t",
      }),
    );

    expect(parsed?.payload).toEqual({
      submissionId: "s1",
      panelistId: 1001,
      qrText: QR_TEXT,
    });
  });

  it("returns null for an unknown event and throws on a bad payload", () => {
    const provider = new AsyncProvider({ queueProvider: fakeQueue() });

    expect(
      provider.parseMessage(JSON.stringify({ event: "NOPE", payload: {} })),
    ).toBeNull();

    expect(() =>
      provider.parseMessage(
        JSON.stringify({
          event: "VALIDATE_RECEIPT",
          payload: { panelistId: "x" },
        }),
      ),
    ).toThrow();
  });
});

describe("ValidateReceipt", () => {
  const run = async (qrText: string, redeemed?: object) => {
    const SubmissionsRepository = fakeSubmissions();
    const AsyncProvider = fakeAsync();
    const InvoicesRepository = { getInvoice: vi.fn(async () => redeemed) };

    await new ValidateReceipt(
      eventParams("VALIDATE_RECEIPT", {
        submissionId: "s1",
        panelistId: 1001,
        qrText,
      }),
      { SubmissionsRepository, AsyncProvider, InvoicesRepository } as never,
    ).onEvent();

    return { SubmissionsRepository, AsyncProvider };
  };

  it("reads the key from the QR URL and moves to the company check", async () => {
    const { SubmissionsRepository, AsyncProvider } = await run(QR_TEXT);

    expect(SubmissionsRepository.updateSubmission).toHaveBeenCalledWith("s1", {
      accessKey: ACCESS_KEY,
      step: "check_company",
    });
    expect(AsyncProvider.dispatch).toHaveBeenCalledWith({
      event: "CHECK_COMPANY",
      payload: { submissionId: "s1", panelistId: 1001, accessKey: ACCESS_KEY },
    });
  });

  it("stops when the QR has no access key", async () => {
    const { SubmissionsRepository, AsyncProvider } = await run(
      "https://example.com",
    );

    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "key_not_found",
    );
    expect(AsyncProvider.dispatch).not.toHaveBeenCalled();
  });

  it("stops when the key was already redeemed", async () => {
    const { SubmissionsRepository, AsyncProvider } = await run(QR_TEXT, {
      accessKey: ACCESS_KEY,
    });

    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "already_redeemed",
    );
    expect(AsyncProvider.dispatch).not.toHaveBeenCalled();
  });
});

describe("FetchInvoice", () => {
  const unauthorized = {
    code: 603,
    code_message: "token without authorization",
    header: { billable: false, price: "0" },
    data: [],
  };

  const run = async (
    accessKey: string,
    {
      redeem = vi.fn(async () => {}),
      liveResponse = unauthorized as object,
    } = {},
  ) => {
    const SubmissionsRepository = fakeSubmissions();
    const AsyncProvider = fakeAsync();
    const InfosimplesProvider = {
      query: vi.fn(async () => ({ response: liveResponse, attempts: 1 })),
    };
    const saveDir = mkdtempSync(join(tmpdir(), "replay-"));

    await new FetchInvoice(
      eventParams("FETCH_INVOICE", {
        submissionId: "s1",
        panelistId: 1001,
        accessKey,
      }),
      {
        SubmissionsRepository,
        AsyncProvider,
        InvoicesRepository: { redeem },
        InfosimplesProvider,
        InfosimplesReplayProvider: new InfosimplesReplayProvider({
          saveDir,
          readDirs: [saveDir, "test/fixtures/replay"],
        }),
      } as never,
    ).onEvent();

    return {
      SubmissionsRepository,
      AsyncProvider,
      InfosimplesProvider,
      redeem,
      saveDir,
    };
  };

  it("redeems the saved invoice and moves to the classification", async () => {
    const { SubmissionsRepository, AsyncProvider, redeem } =
      await run(ACCESS_KEY);

    expect(redeem).toHaveBeenCalledWith({
      panelistId: 1001,
      accessKey: ACCESS_KEY,
      items: expect.arrayContaining([
        expect.objectContaining({
          code: expect.any(String),
          description: expect.any(String),
        }),
      ]),
    });

    expect(SubmissionsRepository.updateSubmission).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({ step: "classify_items" }),
    );
    expect(AsyncProvider.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ event: "CLASSIFY_INVOICE_ITEMS" }),
    );
  });

  it("never pays for a key that has a saved response", async () => {
    const { InfosimplesProvider } = await run(ACCESS_KEY);

    expect(InfosimplesProvider.query).not.toHaveBeenCalled();
  });

  it("queries live without a saved response and stops on 603, saving nothing", async () => {
    const otherKey = `${ACCESS_KEY.slice(0, 43)}0`;
    const { SubmissionsRepository, InfosimplesProvider, redeem, saveDir } =
      await run(otherKey);

    expect(InfosimplesProvider.query).toHaveBeenCalledWith(
      "sefaz/pr/nfce",
      "nfce",
      otherKey,
    );
    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "infosimples_603",
    );
    expect(redeem).not.toHaveBeenCalled();
    expect(existsSync(join(saveDir, `${otherKey}.json`))).toBe(false);
  });

  it("saves a billed live answer so the key is never paid again", async () => {
    const otherKey = `${ACCESS_KEY.slice(0, 43)}0`;
    const billedEmpty = {
      code: 612,
      header: { billable: true, price: "0.22" },
      data: [],
    };
    const { SubmissionsRepository, saveDir } = await run(otherKey, {
      liveResponse: billedEmpty,
    });

    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "infosimples_612",
    );
    expect(existsSync(join(saveDir, `${otherKey}.json`))).toBe(true);
  });

  it("fails an empty 200 without redeeming or saving it, so a retry queries again", async () => {
    const otherKey = `${ACCESS_KEY.slice(0, 43)}0`;
    const emptyAnswer = {
      code: 200,
      header: { billable: true, price: "0.26" },
      data: [{ produtos: [] }],
    };
    const { SubmissionsRepository, redeem, saveDir } = await run(otherKey, {
      liveResponse: emptyAnswer,
    });

    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "infosimples_empty",
    );
    expect(redeem).not.toHaveBeenCalled();
    expect(existsSync(join(saveDir, `${otherKey}.json`))).toBe(false);
  });

  it("does not replay an empty answer saved before this rule", async () => {
    const otherKey = `${ACCESS_KEY.slice(0, 43)}0`;
    const dir = mkdtempSync(join(tmpdir(), "replay-"));
    const replay = new InfosimplesReplayProvider({
      saveDir: dir,
      readDirs: [dir],
    });

    writeFileSync(
      join(dir, `${otherKey}.json`),
      JSON.stringify({ code: 200, data: [{ produtos: [] }] }),
    );

    const { response } = await replay.query("sefaz/pr/nfce", "nfce", otherKey);

    expect(response.code).toBe(NOT_REPLAYED_CODE);
  });

  it("stops when another panelist redeemed the key first", async () => {
    const used = Object.assign(new Error("used"), {
      name: "TransactionCanceledException",
    });
    const { SubmissionsRepository, AsyncProvider } = await run(ACCESS_KEY, {
      redeem: vi.fn(async () => {
        throw used;
      }),
    });

    expect(SubmissionsRepository.failSubmission).toHaveBeenCalledWith(
      "s1",
      "already_redeemed",
    );
    expect(AsyncProvider.dispatch).not.toHaveBeenCalled();
  });
});

describe("PipelineHandler", () => {
  const record = (body: unknown) => ({
    body: JSON.stringify(body),
    attributes: { ApproximateReceiveCount: "1" },
  });

  it("rejects a message that is not one of our events (SQS retries it)", async () => {
    const handler = new PipelineHandler();

    await expect(
      handler.process({
        Records: [record({ event: "NOPE", payload: {} })],
      } as never),
    ).rejects.toThrow("Invalid message payload");
  });

  it("accepts one message per call only", async () => {
    const handler = new PipelineHandler();

    await expect(handler.process({ Records: [] } as never)).rejects.toThrow(
      "more than allowed",
    );
  });
});
