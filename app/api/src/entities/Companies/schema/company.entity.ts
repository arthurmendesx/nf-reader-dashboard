import { schema } from "../../_database/index.js";

// BrasilAPI cache, keyed by CNPJ. Created with `expiresAt` so the TTL refreshes it.
export interface Company {
  cnpj: string;

  status: string;
  cnae: string;
}

export const eCompany = schema.createEntity<Company>().as({
  type: "COMPANY",

  getPartitionKey: ["CNPJ", ".cnpj"],
  getRangeKey: ["#DATA"],
});
