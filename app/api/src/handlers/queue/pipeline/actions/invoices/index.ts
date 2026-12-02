import { CheckCompany } from "./checkCompany.js";
import { FetchInvoice } from "./fetchInvoice.js";
import { ValidateReceipt } from "./validateReceipt.js";

export const invoiceHandlers = [ValidateReceipt, CheckCompany, FetchInvoice];
