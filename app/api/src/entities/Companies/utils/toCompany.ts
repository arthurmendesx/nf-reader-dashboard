import type { BrasilApi } from "../../../types.js";
import type { Company } from "../schema/index.js";

export const toCompany = (cnpj: string, info: BrasilApi): Company => ({
  cnpj,

  name: info.razao_social || null,
  tradeName: info.nome_fantasia || null,

  uf: info.uf || null,
  city: info.municipio || null,

  cnae: info.cnae_fiscal ?? null,
  cnaeDescription: info.cnae_fiscal_descricao || null,
  status: info.descricao_situacao_cadastral || null,
});
