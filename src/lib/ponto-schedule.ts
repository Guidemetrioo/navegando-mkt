import type { Employee, EventItem, PontoRegistro } from '@/types/database';
import { todayInSaoPaulo } from './date-utils';
import { isInternalEmployee, saoPauloMinutes } from './ponto-flow';

/** Rank today's assigned visits by their actual interval, never by array order. */
export function suggestedPontoEvent(employee: Employee | undefined, events: EventItem[], points: PontoRegistro[], now = new Date()): EventItem | null {
  if (!employee || isInternalEmployee(employee)) return null;
  const day = todayInSaoPaulo(now);
  const minute = saoPauloMinutes(now.toISOString());
  const todayPoints = points.filter(p => p.employee_id === employee.id && todayInSaoPaulo(new Date(p.data_hora)) === day);
  const time = (value: string) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : NaN;
  return events.filter(event => event.data === day && event.status !== 'cancelado' && ['gravacao', 'foto'].includes(event.tipo) && event.client_id && event.assigned_employee_ids?.includes(employee.id))
    .map(event => ({ event, start: time(event.hora_inicio), end: time(event.hora_fim) }))
    .filter(({ event, start, end }) => Number.isFinite(start) && Number.isFinite(end) && end > start && !todayPoints.some(p => p.client_id === event.client_id && p.tipo === 'saida'))
    .sort((a, b) => {
      const distance = (item: typeof a) => minute < item.start ? item.start - minute : Math.max(0, minute - item.end);
      return distance(a) - distance(b) || Number(b.start >= minute) - Number(a.start >= minute) || b.start - a.start || a.event.id.localeCompare(b.event.id);
    })[0]?.event || null;
}
