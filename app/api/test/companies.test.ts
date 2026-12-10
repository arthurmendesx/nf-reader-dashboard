import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { type Company, ensureCompany } from "../src/entities/Companies/index.js";
import { BrasilApiProvider } from "../src/providers/brasilApi/index.js";

const CNPJ = "76189406002170";

const fakeCompanies = (stored?: Company) => {
  const store = new Map(stored ? [[stored.cnpj, stored]] : []);

  return {
    getCompany: vi.fn(async (cnpj: string) => store.get(cnpj)),
    saveCompany: vi.fn(async (company: Company) => {
      store.set(company.cnpj, company);
    }),
  };
};

const registry = (municipio: string | null) => ({
  status: 200,
  razao_social: "LOJA TESTE LTDA",
  uf: "PR",
  municipio,
});

// Answers each call with the next body, the way BrasilAPI would after a registry update.
const sequenceFetch = (...bodies: object[]) =>
  vi.fn(async () => new Response(JSON.stringify(bodies.shift()), { status: 200 }));

const provider = (fetchFn: ReturnType<typeof sequenceFetch>) =>
  new BrasilApiProvider({
    fetchFn,
    intervalMs: 0,
    file: join(mkdtempSync(join(tmpdir(), "brasilapi-")), "cache.json"),
  });

describe("ensureCompany", () => {
  it("skips BrasilAPI for a company that already has a city", async () => {
    const fetchFn = sequenceFetch();
    const companies = fakeCompanies({ cnpj: CNPJ, city: "CURITIBA" } as Company);

    const result = await ensureCompany({ cnpj: CNPJ, companies, brasilApi: provider(fetchFn) });

    expect(result).toBe("known");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("asks again when the first registry answer had no city", async () => {
    const fetchFn = sequenceFetch(registry(null), registry("CURITIBA"));
    const companies = fakeCompanies();
    const brasilApi = provider(fetchFn);

    expect(await ensureCompany({ cnpj: CNPJ, companies, brasilApi })).toBe("saved");
    expect((await companies.getCompany(CNPJ))?.city).toBeNull();

    expect(await ensureCompany({ cnpj: CNPJ, companies, brasilApi })).toBe("saved");
    expect((await companies.getCompany(CNPJ))?.city).toBe("CURITIBA");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("asks again when the cache already holds an answer without a city", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "brasilapi-")), "cache.json");
    writeFileSync(file, JSON.stringify({ [CNPJ]: registry(null) }));

    const fetchFn = sequenceFetch(registry("CURITIBA"));
    const brasilApi = new BrasilApiProvider({ fetchFn, intervalMs: 0, file });
    const companies = fakeCompanies();

    expect(await ensureCompany({ cnpj: CNPJ, companies, brasilApi })).toBe("saved");
    expect((await companies.getCompany(CNPJ))?.city).toBe("CURITIBA");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("keeps an incomplete company as known when BrasilAPI is down", async () => {
    const companies = fakeCompanies({ cnpj: CNPJ, city: null } as Company);
    const brasilApi = { lookup: vi.fn(async () => ({ info: { status: 503 }, fromCache: false })) };

    expect(await ensureCompany({ cnpj: CNPJ, companies, brasilApi })).toBe("known");
    expect(companies.saveCompany).not.toHaveBeenCalled();
  });
});
