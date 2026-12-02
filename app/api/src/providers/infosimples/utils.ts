export const BILLED_CODES = new Set([200, 606, 607, 608, 611, 612, 619, 620]);

export const RETRYABLE_CODES = new Set([605, 617, 618]); // not billed; at most 2 more attempts

export const STOP_CODES = new Set([601, 603]);

// not billed: try the unified service once when the state service fails like this
export const UNIFIED_FALLBACK_CODES = new Set([609, 617, 618]);

// Consumer fields: the full and MG formats put the consumer's CPF in destinatario/local_*.
const CONSUMER_FIELDS = new Set([
  "consumidor",
  "destinatario",
  "local_entrega",
  "local_retirada",
]);

const REMOVED_FIELDS = new Set([
  "token",
  "site_receipts",
  "site_receipt",
  "signature",
  "signature_v2",
  "client_name",
  "token_name",
  "remote_ip",
]);

// Removes the consumer (CPF and name) and client metadata before anything is saved.
export const stripConsumerData = (
  value: unknown,
): { cleaned: unknown; hasCpf: boolean } => {
  let hasCpf = false;

  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);

    if (node && typeof node === "object") {
      const result: Record<string, unknown> = {};

      for (const [key, child] of Object.entries(node)) {
        if (CONSUMER_FIELDS.has(key) && child && typeof child === "object") {
          hasCpf ||= Object.entries(child).some(
            ([childKey, childValue]) =>
              childKey.toLowerCase().includes("cpf") && Boolean(childValue),
          );

          result[key] = { removido: true };
        } else if (!REMOVED_FIELDS.has(key)) result[key] = strip(child);
      }

      return result;
    }

    return node;
  };

  return { cleaned: strip(value), hasCpf };
};
