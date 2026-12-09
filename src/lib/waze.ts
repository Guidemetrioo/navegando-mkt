import type { Client } from '@/types/database';

export function wazeDestination(client?: Pick<Client, 'nome' | 'latitude' | 'longitude' | 'endereco'>, local?: string | null): string | null {
  const params = new URLSearchParams({ utm_source: 'navegando_marketing' });
  const lat = client?.latitude, lng = client?.longitude;
  if (typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
      typeof lng === 'number' && Number.isFinite(lng) && Math.abs(lng) <= 180) {
    params.set('ll', `${lat},${lng}`);
    params.set('navigate', 'yes');
  } else {
    const address = client?.endereco?.trim();
    const query = address || [client?.nome?.trim(), local?.trim()].filter(Boolean).join(' ');
    if (!query) return null;
    params.set('q', query);
    if (address) params.set('navigate', 'yes');
  }
  return `https://waze.com/ul?${params}`;
}
