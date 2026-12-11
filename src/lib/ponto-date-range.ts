export type PontoPeriod = 'month' | 'last-month' | 'three-months';
export function pontoDateRange(period: PontoPeriod, today: string) {
  const [year, month] = today.split('-').map(Number);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  if (period === 'last-month') return { start: iso(new Date(Date.UTC(year, month - 2, 1))), end: iso(new Date(Date.UTC(year, month - 1, 0))) };
  return { start: iso(new Date(Date.UTC(year, month - (period === 'three-months' ? 3 : 1), 1))), end: today };
}
