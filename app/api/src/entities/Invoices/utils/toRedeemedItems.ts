import { toProductCode } from "../../Products/index.js";
import { groupItems } from "../../../steps/normalize.js";
import type { NormalizedInvoice } from "../../../types.js";

// Normalized lines -> the items a redemption saves: repeated lines summed, every item with a code.
export const toRedeemedItems = ({
  accessKey,
  issueDate,
  items,
}: NormalizedInvoice) =>
  groupItems(
    items.map((item) => ({ ...item, code: toProductCode(accessKey, item) })),
  ).map(({ code, description, quantity, totalPrice }) => ({
    code,
    description: description ?? "",
    quantity,
    total: totalPrice,
    issuedAt: issueDate,

    category: null,
    segment: null,
  }));
