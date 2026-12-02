import { hashFile, imagePath, listImages } from "../steps/ingestion.js";

import { type Invoice, newInvoice } from "../types.js";

import type { Deps } from "./types.js";

export const registerImages = async ({ invoices }: Deps) => {
  const newInvoices: Invoice[] = [];

  const imageByHashMap = new Map(
    invoices.all().map((invoice) => [invoice.hash, invoice.image]),
  );

  for (const image of await listImages()) {
    if (invoices.get(image)) continue;

    const hash = await hashFile(imagePath(image));
    const invoice = newInvoice(image, hash);

    if (imageByHashMap.has(hash)) {
      invoice.status = "duplicate";
      invoice.skipReason = `duplicate_photo_of_${imageByHashMap.get(hash)}`;
    } else imageByHashMap.set(hash, image);

    newInvoices.push(invoice);
  }

  if (newInvoices.length) invoices.saveMany(newInvoices);

  return newInvoices.length;
};
