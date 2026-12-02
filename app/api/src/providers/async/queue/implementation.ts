import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

import { queues, sqs } from "../../../config.js";

import type { IQueueProvider, SendMessageParams } from "./definition.js";

// LocalStack accepts any credentials; an empty SQS_ENDPOINT uses real AWS and its default chain.
const localStack = sqs.endpoint && {
  endpoint: sqs.endpoint,
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
};

export const sqsClient = new SQSClient({ region: "us-east-1", ...localStack });

// SQS limit is 256 KiB; a payload this big means the data should be in the table, not the message.
const SQS_MAX_SIZE_BYTES = 240_000;

export class QueueProvider implements IQueueProvider {
  private client;

  constructor({ client = sqsClient } = {}) {
    this.client = client;
  }

  private toBody(data: unknown) {
    const body = typeof data === "string" ? data : JSON.stringify(data);

    const size = Buffer.byteLength(body, "utf8");

    if (size > SQS_MAX_SIZE_BYTES)
      throw new Error(`SQS message too big (${size} bytes)`);

    return body;
  }

  async sendMessage({ target, data, delaySeconds }: SendMessageParams) {
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: queues[target],
        MessageBody: this.toBody(data),
        DelaySeconds: delaySeconds,
      }),
    );
  }
}
