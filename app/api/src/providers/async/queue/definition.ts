import type { queues } from "../../../config.js";

export type QueueTarget = keyof typeof queues;

export type SendMessageParams = {
  target: QueueTarget;
  data: unknown;
  delaySeconds?: number;
};

export interface IQueueProvider {
  sendMessage(params: SendMessageParams): Promise<void>;
}
