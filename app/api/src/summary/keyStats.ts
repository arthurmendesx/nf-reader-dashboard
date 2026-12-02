import type { Invoice } from "../types.js";

export const keyStats = (invoices: Invoice[]) => {
  const withoutQr = invoices.filter(
    (invoice) =>
      invoice.qr && !invoice.qr.wasRead && invoice.status !== "duplicate",
  );

  const llmWithKey = withoutQr.filter(
    (invoice) => invoice.llm?.accessKey,
  ).length;

  const llmWithoutKey = withoutQr.filter(
    (invoice) => invoice.llm && !invoice.llm.accessKey,
  ).length;

  return {
    total: invoices.length,
    duplicates: invoices.filter((invoice) => invoice.status === "duplicate")
      .length,

    qrRead: invoices.filter((invoice) => invoice.qr?.wasRead).length,
    withoutQr: withoutQr.length,

    llmWithKey,
    llmWithoutKey,
    notReadByLlm: withoutQr.length - llmWithKey - llmWithoutKey,
  };
};
