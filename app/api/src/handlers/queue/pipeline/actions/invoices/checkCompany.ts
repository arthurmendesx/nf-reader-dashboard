import { AsyncHandler } from "../definition.js";

// BrasilAPI (free): only a CNPJ that does not exist stops the receipt. Network failures never block.
export class CheckCompany extends AsyncHandler({
  event: "CHECK_COMPANY",

  providers: ["AsyncProvider", "SubmissionsRepository", "BrasilApiProvider"],
}) {
  async onEvent() {
    const { submissionId, panelistId, accessKey } = this.payload;

    const { info } = await this.BrasilApiProvider.lookup(
      accessKey.slice(6, 20),
    );

    if (info.status === 404)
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
