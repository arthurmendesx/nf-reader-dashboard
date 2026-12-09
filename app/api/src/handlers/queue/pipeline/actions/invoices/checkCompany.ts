import { ensureCompany } from "../../../../../entities/Companies/index.js";

import { AsyncHandler } from "../definition.js";

// BrasilAPI (free): only a CNPJ that does not exist stops the receipt. Network failures never block.
// A known CNPJ is read from COMPANY, so each store is looked up once, not once per receipt.
export class CheckCompany extends AsyncHandler({
  event: "CHECK_COMPANY",

  providers: [
    "AsyncProvider",
    "SubmissionsRepository",
    "CompaniesRepository",
    "BrasilApiProvider",
  ],
}) {
  async onEvent() {
    const { submissionId, panelistId, accessKey } = this.payload;

    const company = await ensureCompany({
      cnpj: accessKey.slice(6, 20),
      companies: this.CompaniesRepository,
      brasilApi: this.BrasilApiProvider,
    });

    if (company === "not_found")
      return this.SubmissionsRepository.failSubmission(
        submissionId,
        "cnpj_not_found",
      );

    await this.SubmissionsRepository.updateSubmission(submissionId, {
      step: "fetch_invoice",
    });

    await this.AsyncProvider.dispatch({
      event: "FETCH_INVOICE",
      payload: { submissionId, panelistId, accessKey },
    });
  }

  async catch() {
    await this.SubmissionsRepository.failSubmission(
      this.payload.submissionId,
      "check_company_failed",
    );
  }
}
