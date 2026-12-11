/** Restore only the fields changed by this action, rejecting later changes. */
export function restoreFinancialFields<T extends { id: string }>(current: T | undefined, before: T, after: T, fields: readonly (keyof T)[]): T {
  if (!current || current.id !== before.id || current.id !== after.id || fields.some(key => !Object.is(current[key], after[key]))) {
    throw new Error('Este registro mudou depois da sua ação. Atualize os dados antes de corrigir.');
  }
  const restored = { ...current };
  for (const key of fields) {
    if (Object.hasOwn(before, key)) restored[key] = before[key];
    else delete restored[key];
  }
  return restored;
}
