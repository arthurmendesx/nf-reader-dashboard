import type { SQSEvent } from "aws-lambda";

import { inject } from "../../../injectors/index.js";

import { getAsyncHandler } from "./actions/index.js";

// Same as the company queue: one message per invocation (batchSize: 1).
const MAX_MESSAGES = 1;

export class PipelineHandler extends inject.class("AsyncProvider") {
  private async execute(message: string, tries: number) {
    const eventData = this.AsyncProvider.parseMessage(message);

    if (!eventData) throw new Error("Invalid message payload");

    const Handler = getAsyncHandler(eventData.event);

    if (!Handler) throw new Error(`Handler not found for ${eventData.event}`);

    console.error(`SQS_EVENT ${eventData.event} try ${tries}`, eventData.payload);

    const handler = new Handler({ ...eventData, tries });

    try {
      await handler.onEvent();
    } catch (error) {
      console.error(`SQS_EVENT_ERROR ${eventData.event} ${eventData.id}`, error);

      if (!handler.catch) throw error;

      await handler.catch(error);
    }
  }

  async process({ Records }: SQSEvent) {
    if (Records.length !== MAX_MESSAGES)
      throw new Error("Queue received more than allowed messages");

    const [message] = Records;

    await this.execute(
      message.body,
      Number(message.attributes.ApproximateReceiveCount) || 1,
    );
  }
}
