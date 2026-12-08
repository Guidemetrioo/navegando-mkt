/** Select a day belonging to the visible month, preferring today's date on entry. */
export function visibleCalendarDay(year: number, month: number, selected: string | undefined, today: string) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  if (selected?.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}$/.test(selected)) return selected;
  return today.startsWith(prefix) ? today : `${prefix}01`;
}

/** Today's work first, upcoming dates ascending, then recent history descending. */
export function compareOperationalDates(a: string, b: string, today: string) {
  const priority = (day: string) => day === today ? 0 : day > today ? 1 : 2;
  const difference = priority(a) - priority(b);
  if (difference) return difference;
  return a < today && b < today ? b.localeCompare(a) : a.localeCompare(b);
}

const REPORT_GREEN = 'rgba(16, 185, 129, 0.3)';
const REPORT_RED = 'rgba(244, 63, 94, 0.3)';

/** The midpoint of the green/red blend is exactly completed / total (never rounded). */
export function reportCompletionGradient(completed: number, total: number): string | undefined {
  if (!Number.isFinite(total) || !Number.isFinite(completed) || total <= 0) return undefined;
  const ratio = Math.max(0, Math.min(completed, total)) / total * 100;
  if (ratio === 0) return `linear-gradient(90deg, ${REPORT_RED}, ${REPORT_RED})`;
  if (ratio === 100) return `linear-gradient(90deg, ${REPORT_GREEN}, ${REPORT_GREEN})`;
  // A narrow, symmetrical blend keeps its center at the exact completion fraction.
  const halfWidth = Math.min(3, ratio, 100 - ratio);
  return `linear-gradient(90deg, ${REPORT_GREEN} 0%, ${REPORT_GREEN} ${ratio - halfWidth}%, ${REPORT_RED} ${ratio + halfWidth}%, ${REPORT_RED} 100%)`;
}
