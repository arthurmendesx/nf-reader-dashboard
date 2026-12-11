import { useEffect, useRef, useState } from "react";

// Loads on mount and whenever `deps` change; `refreshMs` re-reads only while `shouldPoll` says so.
// Only the latest request may write: an older answer that arrives late is dropped, so the
// screen never shows the result of a filter or page the user already left.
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
        if (!isLatest()) return null;

        setData(value);
        setError(null);
        return value;
      })
      .catch((reason) => {
        if (isLatest()) setError(reason);
        return null;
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
      const value = await reload();

      if (isActive && refreshMs && value !== null && shouldPoll?.(value))
        timer = setTimeout(tick, refreshMs);
    };

    tick();

    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, deps);

  return { data, error, isLoading, reload };
};
