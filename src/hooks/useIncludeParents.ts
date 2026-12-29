import { useCallback, useSyncExternalStore } from 'react';

/** One "Include parents" setting shared by every page, remembered on this device. On by default. */
const KEY = 'vivs-vault:include-parents';
const listeners = new Set<() => void>();

function read(): boolean {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useIncludeParents(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(subscribe, read, () => true);
  const set = useCallback((v: boolean) => {
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* keep the default */ }
    listeners.forEach((fn) => fn());
  }, []);
  return [value, set];
}
