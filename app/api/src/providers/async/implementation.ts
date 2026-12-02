import { randomUUID } from "node:crypto";
import { z } from "zod";

import { type AsyncEvent, asyncEventsByType } from "./config/index.js";

import type {
  AsyncEventSent,
  DispatchEventParams,
  IAsyncProvider,
} from "./definition.js";

import { type IQueueProvider, QueueProvider } from "./queue/index.js";

export class AsyncProvider implements IAsyncProvider {
  private queueProvider: IQueueProvider;

  constructor({
    queueProvider = new QueueProvider(),
  }: { queueProvider?: IQueueProvider } = {}) {
    this.queueProvider = queueProvider;
  }

  async dispatch<Event extends AsyncEvent>({
    event,
    payload,
    secondsDelay,
  }: DispatchEventParams<Event>) {
    const { target } = asyncEventsByType[event];

    const data: AsyncEventSent<Event> = {
      event,
      payload,
      id: randomUUID(),
      timestamp: new Date().toISOString(),
    };

    await this.queueProvider.sendMessage({
      target,
      data,
      delaySeconds: secondsDelay,
    });
  }

  parseMessage(message: string) {
    const { event, payload, ...metadata } = JSON.parse(
      message,
    ) as AsyncEventSent<AsyncEvent>;

    const config = event && asyncEventsByType[event];

    if (!config || !payload) return null;

    return {
      ...metadata,
      event,
      payload: config.getSchema(z).parse(payload),
    } as AsyncEventSent<AsyncEvent>;
  }
}
