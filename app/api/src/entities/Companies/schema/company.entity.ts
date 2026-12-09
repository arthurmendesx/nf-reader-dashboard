import { schema } from "../../_database/index.js";

// The store that issued a receipt, from BrasilAPI. The NFC-e carries the selling branch's own
// CNPJ, so the city is where the purchase happened. Looked up once per CNPJ, not per receipt.
export interface Company {
  cnpj: string;

  name: string | null;
  tradeName: string | null;

  uf: string | null;
  city: string | null;

  cnae: number | null;
  cnaeDescription: string | null;
  status: string | null;
}

export const eCompany = schema.createEntity<Company>().as({
  type: "COMPANY",

  getPartitionKey: ["CNPJ", ".cnpj"],
  getRangeKey: ["#DATA"],
});
