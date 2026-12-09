import { schema } from "../../_database/index.js";
import { type Company, eCompany } from "../schema/index.js";

export class CompaniesRepository {
  private db = schema.from(eCompany);

  getCompany(cnpj: string) {
    return this.db.get({ cnpj });
  }

  listCompanies() {
    return this.db.listAll();
  }

  // BrasilAPI data changes rarely: a second lookup of the same CNPJ just overwrites it.
  async saveCompany(company: Company) {
    await this.db.create(company);
  }
}
