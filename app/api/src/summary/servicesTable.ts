import {
  BASE_PRICE,
  NFCE_SERVICE_MAP,
  UNIFIED_NFCE_SERVICE,
  servicePrice,
} from "../steps/nfceServices.js";
import { STATE_ABBREVIATION_MAP } from "../steps/routing.js";

export const servicesTable = () => {
  const lines = [
    "| cUF | UF | servico (modelo 65) | formato | preco | login | obs |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const [stateCode, service] of Object.entries(NFCE_SERVICE_MAP)) {
    lines.push(
      `| ${stateCode} | ${STATE_ABBREVIATION_MAP[stateCode]} | ${service.service} | ${service.format} | ${servicePrice(service.surcharge).toFixed(2)} | ${service.requiresLogin ? "SIM" : "nao"} | ${service.note ?? ""} |`,
    );
  }

  lines.push(
    "",
    `Preco = base ${BASE_PRICE.toFixed(2)} (faixa de 1 a 500 consultas/mes; cai com o volume) + adicional do servico. A unificada (${UNIFIED_NFCE_SERVICE}) cobra o mesmo adicional da UF da nota.`,
  );

  lines.push(
    "Modelo 59: sefaz/sp/cfe (SP) e sefaz/ce/cfe (CE), 0.26 cada; demais UFs sem servico.",
  );

  return lines.join("\n");
};
