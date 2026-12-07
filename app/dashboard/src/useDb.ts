import { useEffect, useRef, useState } from "react";

// Loads on mount and whenever `deps` change; `refreshMs` re-reads only while `shouldPoll` says so.
export const useDb = <T>(
  load: () => Promise<T>,
  deps: unknown[],
  { refreshMs, shouldPoll }: { refreshMs?: number; shouldPoll?: (data: T) => boolean } = {},
) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const loadRef = useRef(load);

  loadRef.current = load;

  const reload = () =>
    loadRef
      .current()
      .then((value) => {
        setData(value);
        setError(null);
        return value;
      })
      .catch((reason) => {
        setError(reason);
        return null;
      })
      .finally(() => setIsLoading(false));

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
