import type { PontoTipo } from '@/types/database';
import { PONTO_LABELS } from '@/lib/ponto-flow';

const colors: Record<PontoTipo, string> = {
  entrada: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  almoco: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  retorno_almoco: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  saida: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
};
export function PontoTypeBadge({ tipo }: { tipo: PontoTipo }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${colors[tipo]}`}>{PONTO_LABELS[tipo]}</span>;
}
