import { getAsyncHandler, registerHandlers } from "./definition.js";
import { invoiceHandlers } from "./invoices/index.js";
import { productHandlers } from "./products/index.js";

registerHandlers([
  //
  ...invoiceHandlers,
  ...productHandlers,
]);

export { getAsyncHandler };
