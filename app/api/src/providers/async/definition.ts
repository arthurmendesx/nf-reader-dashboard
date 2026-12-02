import type { AsyncEvent, GetAsyncEventPayload } from "./config/index.js";

export type DispatchEventParams<Event extends AsyncEvent> = {
  event: Event;
  payload: GetAsyncEventPayload<Event>;
  secondsDelay?: number;
};

export type AsyncEventSent<Event extends AsyncEvent> = {
  event: Event;
  payload: GetAsyncEventPayload<Event>;
  id: string;
  timestamp: string;
};

export interface IAsyncProvider {
  dispatch<Event extends AsyncEvent>(
    params: DispatchEventParams<Event>,
  ): Promise<void>;

  // null when the message is not one of our events
  parseMessage(message: string): AsyncEventSent<AsyncEvent> | null;
}
