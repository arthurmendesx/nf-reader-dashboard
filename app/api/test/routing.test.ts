import { describe, expect, it } from "vitest";

import {
  NFCE_SERVICE_MAP,
  UNIFIED_NFCE_SERVICE,
  BASE_PRICE,
  servicePrice,
} from "../src/steps/nfceServices.js";
import { STATE_ABBREVIATION_MAP, route } from "../src/steps/routing.js";

const accessKey = (stateCode: string, model: string) =>
  stateCode + "2511" + "12345678000195" + model + "0".repeat(22);

describe("route", () => {
  it("model 65 goes to the state service, with the unified one as fallback", () => {
    expect(route(accessKey("41", "65"))).toEqual({
      type: "query",
      service: "sefaz/pr/nfce",
      paramName: "nfce",
      fallback: UNIFIED_NFCE_SERVICE,
    });

    expect(route(accessKey("35", "65"))).toEqual({
      type: "query",
      service: "sefaz/sp/nfce",
      paramName: "nfce",
      fallback: UNIFIED_NFCE_SERVICE,
    });

    expect(route(accessKey("23", "65"))).toMatchObject({
      service: "sefaz/ce/nfce",
    });

    expect(route(accessKey("31", "65"))).toMatchObject({
      service: "sefaz/mg/nfce-resumida",
    });
  });

  it("uses the full version where it exists, and the summary only where it does not", () => {
    for (const [stateCode, state] of [
      ["11", "ro"],
      ["13", "am"],
      ["29", "ba"],
      ["33", "rj"],
      ["52", "go"],
    ]) {
      expect(route(accessKey(stateCode, "65"))).toMatchObject({
        service: `sefaz/${state}/nfce-completa`,
      });

      expect(NFCE_SERVICE_MAP[stateCode]?.format).toBe("full");
    }

    expect(route(accessKey("24", "65"))).toMatchObject({
      service: "sefaz/rn/nfce-resumida",
    });
  });

  it("model 59 in SP and CE has its own service, with the chave param and no fallback", () => {
    expect(route(accessKey("35", "59"))).toEqual({
      type: "query",
      service: "sefaz/sp/cfe",
      paramName: "chave",
    });

    expect(route(accessKey("23", "59"))).toEqual({
      type: "query",
      service: "sefaz/ce/cfe",
      paramName: "chave",
    });
  });

  it("model 59 in another state has no service", () => {
    expect(route(accessKey("31", "59"))).toEqual({
      type: "skip",
      reason: "no_service_model_59_state_31",
    });
  });

  it("DF requires gov.br login or certificate: skips", () => {
    expect(route(accessKey("53", "65"))).toEqual({
      type: "skip",
      reason: "state_requires_login",
    });

    expect(route(accessKey("53", "59"))).toEqual({
      type: "skip",
      reason: "no_service_model_59_state_53",
    });
  });
});

describe("NFC-e service map", () => {
  it("covers the 27 states, each with a sefaz/<state>/... service", () => {
    expect(Object.keys(NFCE_SERVICE_MAP).sort()).toEqual(
      Object.keys(STATE_ABBREVIATION_MAP).sort(),
    );

    for (const [stateCode, { service }] of Object.entries(NFCE_SERVICE_MAP)) {
      expect(service).toMatch(
        new RegExp(
          `^sefaz/${STATE_ABBREVIATION_MAP[stateCode]?.toLowerCase()}/nfce`,
        ),
      );
    }
  });

  it("only DF requires login; the price is the base plus the surcharge", () => {
    expect(
      Object.entries(NFCE_SERVICE_MAP)
        .filter(([, service]) => service.requiresLogin)
        .map(([stateCode]) => stateCode),
    ).toEqual(["53"]);

    expect(servicePrice(0.04)).toBe(0.26);
    expect(servicePrice(0)).toBe(BASE_PRICE);
  });
});
