import { UNIFIED_NFCE_SERVICE, isStateService } from "../steps/nfceServices.js";

import type { Invoice } from "../types.js";

export type ServiceStats = {
  calls: number;
  successes: number;
  billedCalls: number;
  cost: number;
};

type Call = Invoice["calls"][number];

// invoices from before `calls` existed count as one call with the final result
const callsOf = (invoice: Invoice): Call[] => {
  if (invoice.calls.length) return invoice.calls;
  if (!invoice.infosimples) return [];

  const { code, billable, price } = invoice.infosimples;

  return [{ service: invoice.service, code, billable, price }];
};

const serviceKind = (service: string) =>
  service === UNIFIED_NFCE_SERVICE
    ? "unified"
    : isStateService(service) && !/\/cfe/.test(service)
      ? "state"
      : "cfe";

const addCall = (
  statsMap: Map<string, ServiceStats>,
  key: string,
  call: Call,
) => {
  const stats = statsMap.get(key) ?? {
    calls: 0,
    successes: 0,
    billedCalls: 0,
    cost: 0,
  };

  stats.calls++;

  if (call.code === 200) stats.successes++;

  if (call.billable) {
    stats.billedCalls++;
    stats.cost += call.price ?? 0;
  }

  statsMap.set(key, stats);
};

export const serviceStats = (invoices: Invoice[]) => {
  const byServiceMap = new Map<string, ServiceStats>();
  const byKindMap = new Map<string, ServiceStats>();

  for (const call of invoices.flatMap(callsOf)) {
    addCall(byServiceMap, call.service, call);
    addCall(byKindMap, serviceKind(call.service), call);
  }

  return { byServiceMap, byKindMap };
};

const KIND_LABEL: Record<string, string> = {
  state: "estadual",
  unified: "unificada",
  cfe: "cfe",
};

export const serviceStatsLine = (name: string, stats: ServiceStats) => {
  const rate = stats.calls
    ? ((100 * stats.successes) / stats.calls).toFixed(0)
    : 0;

  const perSuccess = stats.successes
    ? ` (${(stats.cost / stats.successes).toFixed(2)} por 200)`
    : "";

  return `  - ${KIND_LABEL[name] ?? name}: ${stats.calls} chamada(s) | 200: ${stats.successes} (${rate}%) | cobradas ${stats.billedCalls} | custo ${stats.cost.toFixed(2)}${perSuccess}`;
};

export const SERVICE_KINDS = ["state", "unified", "cfe"] as const;
