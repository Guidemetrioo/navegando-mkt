export const LOCATION_MAX_AGE_MS = 120_000;
export const LOCATION_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 30_000, maximumAge: 0 };

/** A resolved street is optional; recognition requires a fresh device position. */
export function pontoLocationBlock(location: { latitude: number | null; longitude: number | null; accuracy: number | null; timestamp: number | null }, permission: string, locating = false, now = Date.now()): string | null {
  if (locating) return 'Obtendo sua localização. Aguarde antes de confirmar.';
  if (permission !== 'granted') return 'Registre sua localização para bater o ponto.';
  if (!Number.isFinite(location.latitude) || location.latitude === null || Math.abs(location.latitude) > 90 || !Number.isFinite(location.longitude) || location.longitude === null || Math.abs(location.longitude) > 180 || !Number.isFinite(location.accuracy) || location.accuracy === null || location.accuracy <= 0) return 'Registre sua localização para bater o ponto.';
  if (!Number.isFinite(location.timestamp) || location.timestamp === null || location.timestamp > now + 5000 || now - location.timestamp > LOCATION_MAX_AGE_MS) return 'Sua localização expirou. Atualize o GPS antes de confirmar o ponto.';
  return null;
}
