import { toRedeemedItems } from "../../../../../entities/Invoices/index.js";
import {
  BILLED_CODES,
  type InfosimplesResponse,
  NOT_REPLAYED_CODE,
  UNIFIED_FALLBACK_CODES,
  stripConsumerData,
} from "../../../../../providers/infosimples/index.js";
import {
  isEmptyAnswer,
  normalizeInvoice,
} from "../../../../../steps/normalize.js";
import { route } from "../../../../../steps/routing.js";
import { createQueriedKeys } from "../../../../../store/queriedKeys.js";

import { AsyncHandler } from "../definition.js";

// Local billing history (data/queried_keys.jsonl), same file the batch runs write.
const queriedKeys = createQueriedKeys();

const isBilled = ({ code, header }: InfosimplesResponse) =>
  Boolean(header?.billable) || BILLED_CODES.has(code);

// SEFAZ data through Infosimples, normalized and redeemed for the panelist.
// A saved response is used first (a billed key is never paid twice); otherwise the real query.
export class FetchInvoice extends AsyncHandler({
  event: "FETCH_INVOICE",

  providers: [
    "AsyncProvider",
    "SubmissionsRepository",
    "InvoicesRepository",
    "InfosimplesProvider",
    "InfosimplesReplayProvider",
  ],
}) {
  private async query(service: string, paramName: string, accessKey: string) {
    const { response: saved } = await this.InfosimplesReplayProvider.query(
      service,
      paramName,
      accessKey,
    );

    if (saved.code !== NOT_REPLAYED_CODE) {
      console.error(`INFOSIMPLES ${accessKey} replay -> ${saved.code}`);

      return saved;
    }

    const { response } = await this.InfosimplesProvider.query(
      service,
      paramName,
      accessKey,
    );

    const price =
      response.header?.price == null ? null : Number(response.header.price);

    console.error(
      `INFOSIMPLES ${accessKey} ${service} -> ${response.code} ${response.code_message ?? ""}`,
      { billable: isBilled(response), price, errors: response.errors ?? [] },
    );

    // Recorded before anything that can throw: the paid answer must survive a failure below.
    queriedKeys.register({
      accessKey,
      service,
      code: response.code,
      billable: Boolean(response.header?.billable),
      price,
      image: "camera",
      timestamp: new Date().toISOString(),
    });

    if (isBilled(response) && !isEmptyAnswer(response))
      await this.InfosimplesReplayProvider.save(
        accessKey,
        stripConsumerData(response).cleaned,
      );

    return response;
  }

  private async getNormalizedInvoice(accessKey: string) {
    const invoiceRoute = route(accessKey);

    if (invoiceRoute.type === "skip") return { error: invoiceRoute.reason };

    const { service, paramName, fallback } = invoiceRoute;

    let response = await this.query(service, paramName, accessKey);

    // the state service answered an unbilled 609/617/618: the unified one, once (as the batch runs)
    if (
      fallback &&
      UNIFIED_FALLBACK_CODES.has(response.code) &&
      !isBilled(response)
    )
      response = await this.query(fallback, paramName, accessKey);

    const data = response.data?.[0];

    if (isEmptyAnswer(response)) return { error: "infosimples_empty" };

    if (response.code !== 200 || !data)
      return { error: `infosimples_${response.code}` };

    return {
      invoice: {
        ...normalizeInvoice(data as Record<string, unknown>),
        accessKey,
      },
    };
  }

  // false when another panelist redeemed the key between the validation and now
  private async redeem(
    panelistId: number,
    items: ReturnType<typeof toRedeemedItems>,
  ) {
    try {
      await this.InvoicesRepository.redeem({
        panelistId,
        accessKey: this.payload.accessKey,
        items,
      });

      return true;
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "TransactionCanceledException"
      )
        return false;

      throw error;
    }
  }

  async onEvent() {
    const { submissionId, panelistId, accessKey } = this.payload;

    const { invoice, error } = await this.getNormalizedInvoice(accessKey);

    if (!invoice)
      return this.SubmissionsRepository.failSubmission(submissionId, error);

    const isRedeemed = await this.redeem(panelistId, toRedeemedItems(invoice));

    if (!isRedeemed)
      return this.SubmissionsRepository.failSubmission(
        submissionId,
        "already_redeemed",
      );

    await this.SubmissionsRepository.updateSubmission(submissionId, {
      step: "classify_items",
      storeName: invoice.issuerName,
      total: invoice.total,
    });

    await this.AsyncProvider.dispatch({
      event: "CLASSIFY_INVOICE_ITEMS",
      payload: { submissionId, panelistId, accessKey },
    });
  }

  async catch() {
    await this.SubmissionsRepository.failSubmission(
      this.payload.submissionId,
      "fetch_invoice_failed",
    );
  }
}
