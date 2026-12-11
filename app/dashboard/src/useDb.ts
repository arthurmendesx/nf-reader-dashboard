import { useEffect, useRef, useState } from "react";

// Loads on mount and whenever `deps` change; `refreshMs` re-reads only while `shouldPoll` says so.
// Only the latest request may write: an older answer that arrives late is dropped, so the
// screen never shows the result of a filter or page the user already left. A dropped poll
// still schedules the next one: the request that replaced it (a manual refresh) does not.
export const useDb = <T>(
  load: () => Promise<T>,
  deps: unknown[],
  { refreshMs, shouldPoll }: { refreshMs?: number; shouldPoll?: (data: T) => boolean } = {},
) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const loadRef = useRef(load);
  const latestRef = useRef(0);

  loadRef.current = load;

  const reload = () => {
    const request = ++latestRef.current;
    const isLatest = () => request === latestRef.current;

    return loadRef
      .current()
      .then((value) => {
        if (!isLatest()) return { value: null, isStale: true };

        setData(value);
        setError(null);
        return { value, isStale: false };
      })
      .catch((reason) => {
        if (isLatest()) setError(reason);
        return { value: null, isStale: !isLatest() };
      })
      .finally(() => {
        if (isLatest()) setIsLoading(false);
      });
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isActive = true;

    setIsLoading(true);

    const tick = async () => {
      const { value, isStale } = await reload();
      const shouldContinue = isStale || (value !== null && shouldPoll?.(value));

      if (isActive && refreshMs && shouldContinue) timer = setTimeout(tick, refreshMs);
    };

    tick();

    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, deps);

  return { data, error, isLoading, reload };
};
