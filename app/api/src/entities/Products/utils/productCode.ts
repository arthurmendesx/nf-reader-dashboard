import { createHash } from "node:crypto";

import { normalizeDescription } from "./normalizeDescription.js";

// MG (cUF 31): the unified service returns line numbers and the summary returns no code.
const STATES_WITHOUT_ITEM_CODE = ["31"];

// The store's item code, or one derived from the description so the same product repeats it.
export const toProductCode = (
  accessKey: string,
  { code, description }: { code: string | null; description: string | null },
) => {
  if (code && !STATES_WITHOUT_ITEM_CODE.includes(accessKey.slice(0, 2)))
    return code;

  const hash = createHash("sha1")
    .update(normalizeDescription(description ?? ""))
    .digest("hex");

  return `GEN-${hash.slice(0, 10)}`;
};
