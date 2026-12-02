import { inject } from "../../../../injectors/index.js";
import type {
  AsyncEvent,
  AsyncEventSent,
} from "../../../../providers/async/index.js";

type AvailableInstances = ReturnType<typeof inject.dump>;

type InstanceName = keyof AvailableInstances;

export type AsyncHandlerParams<Event extends AsyncEvent> =
  AsyncEventSent<Event> & {
    // times SQS delivered this message; only goes up when an earlier try threw
    tries: number;
  };

type HandlerInstance = {
  onEvent(): Promise<void>;
  catch?(error: unknown): Promise<void>;
};

// Each class takes only its own event's params; the registry pairs event and class at runtime.
type GenericHandler = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (params: any): HandlerInstance;
  event: AsyncEvent;
};

const registeredHandlers: Partial<Record<AsyncEvent, GenericHandler>> = {};

// Base of every action: the event payload plus the providers it asks for, as `this.X`.
// Tests pass fakes as the second constructor argument.
export function AsyncHandler<
  Event extends AsyncEvent,
  Name extends InstanceName = never,
>({ event, providers = [] }: { event: Event; providers?: Name[] }) {
  const Injected = inject.class(...providers);

  type Instances = ConstructorParameters<typeof Injected>[0];

  abstract class Handler {
    static event = event;

    constructor(params: AsyncHandlerParams<Event>, instances?: Instances) {
      Object.assign(this, new Injected(instances));
      Object.assign(this, params);
    }

    abstract onEvent(): Promise<void>;

    // Defined: the error ends here (no SQS retry). Undefined: it is thrown and SQS retries.
    catch?(error: unknown): Promise<void>;
  }

  return Handler as unknown as {
    new (
      params: AsyncHandlerParams<Event>,
      instances?: Instances,
    ): Handler & AsyncHandlerParams<Event> & Pick<AvailableInstances, Name>;

    event: Event;
  };
}

export function registerHandlers(handlers: GenericHandler[]) {
  for (const Handler of handlers) {
    if (registeredHandlers[Handler.event])
      throw new Error(`Multiple handlers for ${Handler.event}`);

    registeredHandlers[Handler.event] = Handler;
  }
}

export const getAsyncHandler = (event: AsyncEvent) => registeredHandlers[event];
