import { schema } from "../../_database/index.js";
import { type Submission, eSubmission } from "../schema/index.js";

type UpdateValues = Partial<Omit<Submission, "id" | "createdAt" | "updatedAt">>;

export class SubmissionsRepository {
  private db = schema.from(eSubmission);

  createSubmission({
    panelistId,
    qrText,
  }: Pick<Submission, "panelistId" | "qrText">) {
    return this.db.create({
      panelistId,
      qrText,

      step: "validate_receipt",
      error: null,

      accessKey: null,
      storeName: null,
      total: null,
      items: [],
    });
  }

  listRecentSubmissions(limit: number) {
    return this.db.list({ limit, retrieveOrder: "DESC" });
  }

  listSubmissions() {
    return this.db.listAll();
  }

  getSubmission(id: string) {
    return this.db.get({ id });
  }

  async updateSubmission(id: string, values: UpdateValues) {
    await this.db.update({ id, values });
  }

  // Stops the flow at the current step; the web shows the reason.
  async failSubmission(id: string, error: string) {
    await this.db.update({ id, values: { error } });
  }
}
