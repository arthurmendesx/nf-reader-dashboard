import type { ProductKey } from "../schema/index.js";

// The CNPJ root (key positions 7-14) groups every branch of a chain, so it scopes the store's code.
export const toProductKey = ({
  accessKey,
  code,
}: {
  accessKey: string;
  code: string;
}): ProductKey => ({ cnpjRoot: accessKey.slice(6, 14), code });

// One string per product, for maps and the vector store. The root never contains "#".
export const toProductId = ({ cnpjRoot, code }: ProductKey) =>
  `${cnpjRoot}#${code}`;

export const fromProductId = (id: string): ProductKey => {
  const separator = id.indexOf("#");

  return { cnpjRoot: id.slice(0, separator), code: id.slice(separator + 1) };
};
