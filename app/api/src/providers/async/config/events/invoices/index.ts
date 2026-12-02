import { checkCompanyEvent } from "./checkCompany.js";
import { fetchInvoiceEvent } from "./fetchInvoice.js";
import { validateReceiptEvent } from "./validateReceipt.js";

export const invoiceEvents = [
  validateReceiptEvent,
  checkCompanyEvent,
  fetchInvoiceEvent,
];
