import type { z } from "zod";

import { asyncEvents } from "./events/index.js";
import type { EventConfig } from "./helper.js";

type PossibleEvent = (typeof asyncEvents)[number];

export type AsyncEvent = PossibleEvent["type"];

export const asyncEventsByType = Object.fromEntries(
  asyncEvents.map((config) => [config.type, config]),
) as unknown as Record<AsyncEvent, EventConfig>;

export type GetAsyncEventPayload<Event extends AsyncEvent> = z.infer<
  ReturnType<Extract<PossibleEvent, { type: Event }>["getSchema"]>
>;
