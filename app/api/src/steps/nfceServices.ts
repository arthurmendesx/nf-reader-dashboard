// Infosimples NFC-e services (model 65) by state, from the public catalog
// (https://infosimples.com/consultas/apis.json, updated 2026-11-13).
// Price per query = BASE_PRICE (first volume tier, drops with monthly volume) + the service surcharge.

export const BASE_PRICE = 0.22;

export const UNIFIED_NFCE_SERVICE = "sefaz/nfce";

// standard: same shape as the unified service | full: nfe/produtos/totais (has NCM and EAN) | mg: produtos_servicos
export type NfceFormat = "standard" | "full" | "mg";

export type StateNfceService = {
  service: string;
  format: NfceFormat;
  surcharge: number;
  requiresLogin: boolean;
  note?: string;
};

const standard = (state: string, surcharge: number): StateNfceService => ({
  service: `sefaz/${state}/nfce`,
  format: "standard",
  surcharge,
  requiresLogin: false,
});

const summary = (state: string, surcharge: number): StateNfceService => ({
  service: `sefaz/${state}/nfce-resumida`,
  format: "standard",
  surcharge,
  requiresLogin: false,
});

// preferred where it exists: same base price and it carries NCM and EAN
const full = (state: string, surcharge: number): StateNfceService => ({
  service: `sefaz/${state}/nfce-completa`,
  format: "full",
  surcharge,
  requiresLogin: false,
});

// key: state code (cUF)
export const NFCE_SERVICE_MAP: Record<string, StateNfceService> = {
  "11": full("ro", 0.06),
  "12": standard("ac", 0),
  "13": full("am", 0),
  "14": {
    ...standard("rr", 0.04),
    note: "total comes in valor_pago (no valor_total)",
  },
  "15": standard("pa", 0.04),
  "16": standard("ap", 0),
  "17": standard("to", 0.04),
  "21": standard("ma", 0.04),
  "22": standard("pi", 0.04),
  "23": {
    service: "sefaz/ce/nfce",
    format: "full",
    surcharge: 0,
    requiresLogin: false,
    note: "only exists in the full format",
  },
  "24": summary("rn", 0),
  "25": standard("pb", 0.04),
  "26": standard("pe", 0.04),
  "27": standard("al", 0.04),
  "28": standard("se", 0.04),
  "29": full("ba", 0),
  "31": {
    service: "sefaz/mg/nfce-resumida",
    format: "mg",
    surcharge: 0.04,
    requiresLogin: false,
    note: "only has the summary: own format, no item code, NCM or EAN",
  },
  "32": standard("es", 0.04),
  "33": full("rj", 0.04),
  "35": {
    service: "sefaz/sp/nfce",
    format: "full",
    surcharge: 0.04,
    requiresLogin: false,
    note: "only exists in the full format",
  },
  "41": standard("pr", 0),
  "42": standard("sc", 0.04),
  "43": {
    ...summary("rs", 0),
    note: "nfce-svrs requires gov.br login or certificate",
  },
  "50": standard("ms", 0.04),
  "51": standard("mt", 0.04),
  "52": full("go", 0.04),
  "53": {
    service: "sefaz/df/nfce",
    format: "standard",
    surcharge: 0.08,
    requiresLogin: true,
    note: "requires login_cpf/login_senha (gov.br) or pkcs12_cert/pkcs12_pass",
  },
};

export const servicePrice = (surcharge: number) =>
  Math.round((BASE_PRICE + surcharge) * 100) / 100;

// The unified service charges the same surcharge as the invoice's state.
export const isStateService = (service: string) =>
  /^sefaz\/[a-z]{2}\//.test(service) && service !== UNIFIED_NFCE_SERVICE;
