import type { Employee, PontoRegistro, PontoTipo } from '@/types/database';
import { todayInSaoPaulo } from './date-utils';

export const PONTO_LABELS: Record<PontoTipo, string> = {
  entrada: 'Entrada',
  almoco: 'Início do almoço',
  retorno_almoco: 'Término do almoço',
  saida: 'Saída',
};
export const INTERNAL_PONTO_SEQUENCE: PontoTipo[] = ['entrada', 'almoco', 'retorno_almoco', 'saida'];

export function isInternalEmployee(employee: Employee | undefined): boolean {
  if (!employee) return false;
  if (employee.regime) return employee.regime === 'interno';
  return !['filmmaker', 'modelo', 'criadora'].includes(employee.funcao || '');
}

/** Every type can be recorded once per local day, independent of other punches. */
export function availablePontoTypes(employeeId:string,pontos:PontoRegistro[],now=new Date()):PontoTipo[]{
 const day=todayInSaoPaulo(now);
 const recorded=new Set(pontos.filter(p=>p.employee_id===employeeId && todayInSaoPaulo(new Date(p.data_hora))===day).map(p=>p.tipo));
 return INTERNAL_PONTO_SEQUENCE.filter(type=>!recorded.has(type));
}

/** Recorded sequence takes precedence over the clock, including late arrivals. */
export function nextPonto(
  employee: Employee | undefined, pontos: PontoRegistro[],
  now = new Date(), _clientId: string | null = null,
): PontoTipo | null {
  // Keep the argument for existing callers; location no longer scopes the sequence.
  void _clientId;
  if (!employee) return null;
  return availablePontoTypes(employee.id,pontos,now)[0] || null;
}

export function saoPauloMinutes(value: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
  return Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value);
}

/** New four-punch days use the real interval. Closed legacy three-punch days retain their prior estimate. */
export function internalWorkPeriod(records: PontoRegistro[]) {
  const sorted = [...records].sort((a,b) => Date.parse(a.data_hora) - Date.parse(b.data_hora));
  const entry = sorted.find(p => p.tipo === 'entrada');
  const lunch = sorted.find(p => p.tipo === 'almoco' && (!entry || p.data_hora >= entry.data_hora));
  const returned = sorted.find(p => p.tipo === 'retorno_almoco' && lunch && p.data_hora >= lunch.data_hora);
  const exit = sorted.find(p => p.tipo === 'saida' && entry && p.data_hora >= entry.data_hora);
  const start = entry ? saoPauloMinutes(entry.data_hora) : null;
  const endRecord = exit || sorted.at(-1);
  const end = endRecord ? saoPauloMinutes(endRecord.data_hora) : null;
  const span = entry && endRecord ? Math.max(0, (Date.parse(endRecord.data_hora) - Date.parse(entry.data_hora)) / 60000) : 0;
  const breakMinutes = lunch && returned
    ? Math.max(0, (Date.parse(returned.data_hora) - Date.parse(lunch.data_hora)) / 60000)
    : lunch && exit ? (span <= 360 ? 15 : 60) : 0;
  // While still at lunch, count only work completed before the break.
  const worked = lunch && !returned && !exit && entry
    ? Math.max(0, (Date.parse(lunch.data_hora) - Date.parse(entry.data_hora)) / 60000)
    : Math.max(0, span - breakMinutes);
  return { start, end, breakMinutes, workedMinutes: worked, legacyEstimated: Boolean(lunch && exit && !returned) };
}
