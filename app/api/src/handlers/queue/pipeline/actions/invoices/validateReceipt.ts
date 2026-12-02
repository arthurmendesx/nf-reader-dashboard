import { KEY_RULE } from "../../../../../config.js";
import { route } from "../../../../../steps/routing.js";
import { parseAccessKey, validateKey } from "../../../../../steps/validateKey.js";

import { AsyncHandler } from "../definition.js";

// Local and free: QR text -> access key -> key rules -> a SEFAZ service exists -> not redeemed yet.
export class ValidateReceipt extends AsyncHandler({
  event: "VALIDATE_RECEIPT",

  providers: ["AsyncProvider", "SubmissionsRepository", "InvoicesRepository"],
}) {
  private async getRejection(accessKey: string) {
    const validation = validateKey(accessKey, { models: KEY_RULE.models });

    if (!validation.ok) return validation.reason;

    const invoiceRoute = route(accessKey);

    if (invoiceRoute.type === "skip") return invoiceRoute.reason;

    if (await this.InvoicesRepository.getInvoice(accessKey))
      return "already_redeemed";

    return null;
  }

  async onEvent() {
    const { submissionId, panelistId, qrText } = this.payload;

    const accessKey = parseAccessKey(qrText);

    if (!accessKey)
      return this.SubmissionsRepository.failSubmission(
        submissionId,
        "key_not_found",
      );

    const rejection = await this.getRejection(accessKey);

    if (rejection)
      return this.SubmissionsRepository.failSubmission(submissionId, rejection);

    await this.SubmissionsRepository.updateSubmission(submissionId, {
      accessKey,
      step: "check_company",
    });

    await this.AsyncProvider.dispatch({
      event: "CHECK_COMPANY",
      payload: { submissionId, panelistId, accessKey },
    });
  }

  async catch() {
    await this.SubmissionsRepository.failSubmission(
      this.payload.submissionId,
      "validate_receipt_failed",
    );
  }
}
