import { NFCE_SERVICE_MAP, UNIFIED_NFCE_SERVICE } from "./nfceServices.js";

export type Route =
  | {
      type: "query";
      service: string;
      paramName: "nfce" | "chave";
      fallback?: string;
    } // paramName is the Infosimples form field
  | { type: "skip"; reason: string };

export const route = (accessKey: string): Route => {
  const stateCode = accessKey.slice(0, 2);
  const model = accessKey.slice(20, 22);

  if (model === "65") {
    const stateService = NFCE_SERVICE_MAP[stateCode];

    if (!stateService)
      return {
        type: "query",
        service: UNIFIED_NFCE_SERVICE,
        paramName: "nfce",
      };

    if (stateService.requiresLogin)
      return { type: "skip", reason: "state_requires_login" };

    return {
      type: "query",
      service: stateService.service,
      paramName: "nfce",
      fallback: UNIFIED_NFCE_SERVICE,
    };
  }

  if (model === "59" && stateCode === "35")
    return { type: "query", service: "sefaz/sp/cfe", paramName: "chave" };

  if (model === "59" && stateCode === "23")
    return { type: "query", service: "sefaz/ce/cfe", paramName: "chave" };

  return {
    type: "skip",
    reason: `no_service_model_${model}_state_${stateCode}`,
  };
};

export const STATE_ABBREVIATION_MAP: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};
