type Result = { street: string; expires: number };
/** Bound historical street lookups: no page-wide burst of authenticated database calls. */
export function createStreetLookup(fetcher: typeof fetch = fetch, now = Date.now) {
  const cache = new Map<string, Result>();
  const pending = new Map<string, Promise<string>>();
  const queue: (() => void)[] = [];
  let active = 0, disabledUntil = 0;
  const pump = () => { while (active < 2 && queue.length) { active++; queue.shift()!(); } };
  return (lat: number, lng: number): Promise<string> => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return Promise.resolve('Rua não identificada');
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const prior = cache.get(key);
    if (prior && prior.expires > now()) return Promise.resolve(prior.street);
    if (pending.has(key)) return pending.get(key)!;
    const request = new Promise<string>(resolve => {
      queue.push(() => { void (async () => {
        let street = 'Rua não identificada', lifetime = 30000;
        try {
          if (disabledUntil <= now()) {
            const response = await fetcher(`/api/geocode/reverse?lat=${lat}&lng=${lng}`, { signal: AbortSignal.timeout(10000) });
            const data = await response.json();
            if (data.geocoding === 'not_configured') disabledUntil = now() + 300000;
            if (response.ok && typeof data.street === 'string' && data.street.trim()) { street = data.street; lifetime = 86400000; }
            else if (!response.ok) street = 'Consulta de rua indisponível';
          }
        } catch { street = 'Não foi possível consultar a rua'; }
        finally {
          if (cache.size >= 512) cache.delete(cache.keys().next().value!);
          cache.set(key, { street, expires: now() + lifetime });
          pending.delete(key); active--; resolve(street); pump();
        }
      })(); });
    });
    pending.set(key, request); pump(); return request;
  };
}
export const lookupStreet = createStreetLookup();
