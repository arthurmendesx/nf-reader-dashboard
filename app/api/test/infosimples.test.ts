import { describe, expect, it, vi } from "vitest";

import {
  InfosimplesProvider,
  STOP_CODES,
  stripConsumerData,
} from "../src/providers/infosimples/index.js";

import { loadFixtureFile } from "./helpers.js";

const httpResponse = (code: number, extra: object = {}) =>
  ({
    json: async () => ({
      code,
      code_message: `m${code}`,
      header: { billable: code === 200, price: "0.26" },
      ...extra,
    }),
    status: 200,
  }) as Response;

const createClient = (codes: number[]) => {
  const fetchFn = vi.fn<typeof fetch>();

  for (const code of codes) fetchFn.mockResolvedValueOnce(httpResponse(code));

  const wait = vi.fn(async (_ms: number) => undefined);

  return {
    fetchFn,
    wait,
    api: new InfosimplesProvider({ token: "t", fetchFn, wait }),
  };
};

describe("infosimples: retry", () => {
  it.each([605, 617, 618])(
    "retries %i up to 2 times, with growing waits",
    async (code) => {
      const { api, fetchFn, wait } = createClient([code, code, 200]);
      const { response, attempts } = await api.query("sefaz/nfce", "nfce", "x");

      expect(response.code).toBe(200);
      expect(attempts).toBe(3);
      expect(fetchFn).toHaveBeenCalledTimes(3);
      expect(wait.mock.calls.map((call) => call[0])).toEqual([10_000, 20_000]);
    },
  );

  it("stops after 2 more attempts and returns the code", async () => {
    const { api, fetchFn } = createClient([605, 605, 605, 200]);

    expect((await api.query("s", "nfce", "x")).response.code).toBe(605);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it.each([200, 606, 607, 608, 611, 612, 619, 620])(
    "never repeats the billed code %i",
    async (code) => {
      const { api, fetchFn } = createClient([code, 200]);
      const { attempts } = await api.query("s", "nfce", "x");

      expect(attempts).toBe(1);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    },
  );

  it("601 and 603 are the codes that stop the batch", () => {
    expect([...STOP_CODES].sort()).toEqual([601, 603]);
  });

  it("sends form-urlencoded with token, param and timeout=300", async () => {
    const { api, fetchFn } = createClient([200]);

    await api.query("sefaz/nfce", "nfce", "KEY");

    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];

    expect(String(url)).toBe(
      "https://api.infosimples.com/api/v2/consultas/sefaz/nfce",
    );

    expect(String(init?.body)).toBe("token=t&nfce=KEY&timeout=300");
  });

  it("a non-JSON response becomes code -1 without retrying", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue({
      json: async () => {
        throw new Error("x");
      },
      status: 502,
    } as unknown as Response);

    const api = new InfosimplesProvider({
      token: "t",
      fetchFn,
      wait: async () => undefined,
    });

    expect((await api.query("s", "nfce", "x")).response.code).toBe(-1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("stripConsumerData", () => {
  it("removes the consumer and client metadata at any level and reports whether there was a CPF", () => {
    const { cleaned, hasCpf } = stripConsumerData({
      code: 200,
      header: {
        client_name: "Fulano",
        token_name: "123.456.789-00",
        remote_ip: "1.2.3.4",
        price: "0.26",
      },
      data: [
        { consumidor: { cpf: "123.456.789-00", nome: "Fulano" }, total: 1 },
      ],
    });

    expect(hasCpf).toBe(true);
    expect(JSON.stringify(cleaned)).not.toMatch(/Fulano|123\.456|1\.2\.3\.4/);

    expect(cleaned).toMatchObject({
      data: [{ consumidor: { removido: true }, total: 1 }],
      header: { price: "0.26" },
    });
  });

  it("hasCpf is false when the consumer came empty", () => {
    expect(
      stripConsumerData({ data: [{ consumidor: { cpf: "", nome: "" } }] })
        .hasCpf,
    ).toBe(false);
  });

  it("removes destinatario (CPF and name) from the full and MG formats, at any level", () => {
    for (const name of ["nfce-sp-full.json", "nfce-mg-summary.json"]) {
      const { cleaned, hasCpf } = stripConsumerData(loadFixtureFile(name));

      expect(hasCpf).toBe(true);

      expect(JSON.stringify(cleaned)).not.toMatch(
        /123\.456\.789|12345678909|CONSUMIDOR DE TESTE/,
      );
    }
  });
});
