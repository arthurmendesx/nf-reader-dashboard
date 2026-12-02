import { invoiceEvents } from "./invoices/index.js";
import { productEvents } from "./products/index.js";

export const asyncEvents = [
  //
  ...invoiceEvents,
  ...productEvents,
];
