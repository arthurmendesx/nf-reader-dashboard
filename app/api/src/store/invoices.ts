import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

import { z } from "zod";

import { paths } from "../config.js";
import { type Invoice, invoiceSchema } from "../types.js";

// invoices.json: every invoice with its status and the result of each step (lets a batch resume).
export const createInvoiceStore = (file = paths.invoices) => {
  const invoiceMap = new Map<string, Invoice>();

  if (existsSync(file)) {
    for (const invoice of z
      .array(invoiceSchema)
      .parse(JSON.parse(readFileSync(file, "utf8"))))
      invoiceMap.set(invoice.image, invoice);
  }

  const persist = () => {
    mkdirSync(dirname(file), { recursive: true });

    writeFileSync(
      `${file}.tmp`,
      JSON.stringify([...invoiceMap.values()], null, 1),
    );

    renameSync(`${file}.tmp`, file);
  };

  return {
    all: () => [...invoiceMap.values()],
    get: (image: string) => invoiceMap.get(image),
    save: (invoice: Invoice) => {
      invoiceMap.set(invoice.image, invoice);
      persist();
    },
    saveMany: (invoices: Invoice[]) => {
      for (const invoice of invoices) invoiceMap.set(invoice.image, invoice);

      persist();
    },
  };
};

export type InvoiceStore = ReturnType<typeof createInvoiceStore>;
