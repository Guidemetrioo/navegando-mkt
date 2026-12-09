import type { EventItem } from '@/types/database';

export function isEventOverdue(event: Pick<EventItem, 'data' | 'hora_fim' | 'status'>, now = Date.now()): boolean {
  if (event.status === 'cancelado') return false;
  const time = event.hora_fim || '23:59:59';
  const deadline = new Date(`${event.data}T${time.length === 5 ? `${time}:00` : time}-03:00`).getTime();
  return Number.isFinite(deadline) && deadline < now;
}
