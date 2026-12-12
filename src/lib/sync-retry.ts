export const SYNC_RETRY_DELAYS = [2000, 5000, 10000] as const;
export function isTransientSyncStatus(status: number) {
  return status === 408 || status === 429 || status >= 500 && status <= 599;
}
/** Bounded retries. The caller retains its original payload/request ID. */
export function createSyncRetry(
  schedule: (callback: () => void, delay: number) => ReturnType<typeof setTimeout> = setTimeout,
  cancel: (timer: ReturnType<typeof setTimeout>) => void = clearTimeout
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let operation = '', attempt = 0;
  let active = true;
  function clear(reset = true) {
      if (timer !== undefined) cancel(timer);
      timer = undefined;
      if (reset) { operation = ''; attempt = 0; }
  }
  return {
    clear,
    start() { active = true; },
    stop() { active = false; clear(); },
    schedule(key: string, callback: () => void): boolean {
      if (!active || timer !== undefined) return false;
      if (operation !== key) { operation = key; attempt = 0; }
      const delay = SYNC_RETRY_DELAYS[attempt];
      if (delay === undefined) return false;
      attempt++;
      timer = schedule(() => { timer = undefined; if (active) callback(); }, delay);
      return true;
    }
  };
}
