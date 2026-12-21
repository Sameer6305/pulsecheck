/**
 * Runs an async loader and tracks { data, error, loading }. Every page uses it, so loading and
 * error handling look the same everywhere.
 *
 *   const { data, error, loading, reload } = useAsync(() => getMonitor(id), [id], { refreshMs: 30000 });
 *
 * - `loading` is true only until the first result; background refreshes keep showing old data.
 * - `refreshMs` re-runs the loader on an interval (dashboard auto-refresh).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useAsync(loader, deps, { refreshMs } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  const loaderRef = useRef(loader);

  useEffect(() => {
    loaderRef.current = loader;
  });

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    loaderRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((error) => {
        if (!cancelled) setState((prev) => ({ data: prev.data, error, loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `deps` are the caller's inputs (like an id); re-run whenever they change or on reload().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  useEffect(() => {
    if (!refreshMs) return undefined;
    const timer = setInterval(reload, refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs, reload]);

  const setData = useCallback((data) => setState((prev) => ({ ...prev, data })), []);

  return { ...state, reload, setData };
}
