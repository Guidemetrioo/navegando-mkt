'use client';
import { useEffect, useRef, useState } from 'react';
import type { PontoRegistro, PontoTipo } from '@/types/database';
import { useAgenda } from '@/context/AgendaContext';
import { PONTO_LABELS } from '@/lib/ponto-flow';

interface Adjustment {
  autor_nome: string; em: string; motivo: string;
  antes: { data_hora: string; tipo: PontoTipo } | null; depois: { data_hora: string; tipo: PontoTipo } | null;
}
function saoPauloInput(iso: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(' ', 'T');
}
function displayTime(iso: string) { return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }); }

export function PontoAdjustmentModal({ ponto, onClose, onSaved, mode = 'adjust' }: { mode?: 'adjust' | 'delete'; ponto: Pick<PontoRegistro, 'id' | 'employee_id' | 'employee' | 'tipo' | 'data_hora' | 'client_id'>; onClose: () => void; onSaved: () => Promise<void> }) {
  const { clients } = useAgenda();
  const [clientId, setClientId] = useState(ponto.client_id || '');
  const [baseline, setBaseline] = useState({ tipo: ponto.tipo, data_hora: ponto.data_hora });
  const [revision, setRevision] = useState<number | null>(null);
  const [dateTime, setDateTime] = useState(() => saoPauloInput(ponto.data_hora));
  const [tipo, setTipo] = useState<PontoTipo>(ponto.tipo);
  const [motivo, setMotivo] = useState('');
  const [history, setHistory] = useState<Adjustment[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const dialog = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/ponto/adjustments?id=${encodeURIComponent(ponto.id)}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Não foi possível abrir o ponto.');
      if (!body.ready) throw new Error('A função de ajuste aguarda ativação na base central. Nenhum ponto foi alterado.');
      setBaseline({ tipo: body.record.tipo, data_hora: body.record.data_hora }); setRevision(body.record.revision); setDateTime(saoPauloInput(body.record.data_hora)); setTipo(body.record.tipo); setHistory(body.record.ajustes || []); setClientId(body.record.client_id || '');
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => { controller.abort(); previous?.focus(); };
  }, [ponto.id]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (!revision || saving) return;
    setSaving(true); setError('');
    try {
      const response = await fetch('/api/ponto/adjustments', { method: mode === 'delete' ? 'DELETE' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pointId: ponto.id, revision, dataHora: new Date(`${dateTime}-03:00`).toISOString(), tipo, motivo, clientId: clientId || null, requestId: requestId.current }) });
      const result = await response.json();
      if (!response.ok || !result.saved) throw new Error(result.error || 'Não foi possível confirmar o ajuste.');
      await onSaved(); onClose();
    } catch(error) { setError(error instanceof Error ? error.message : 'Não foi possível confirmar o ajuste. Tente novamente nesta tela.'); }
    finally { setSaving(false); }
  };
  return <div className="fixed inset-0 z-[80] bg-black/75 flex items-center justify-center p-3">
    <form ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ponto-adjustment-title" onSubmit={submit}
      onKeyDown={event => {
        if (event.key === 'Escape' && !saving) onClose();
        if (event.key === 'Tab') {
          const fields = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || []);
          const first = fields[0], last = fields[fields.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }} className="w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3"><h2 id="ponto-adjustment-title" className="text-lg font-bold">{mode === 'delete' ? 'Apagar ponto' : 'Ajustar ponto'}</h2><button type="button" onClick={onClose} disabled={saving} className="min-h-11 px-2 text-sm">Fechar</button></div>
      <p className="text-sm font-semibold">{ponto.employee?.nome || ponto.employee_id}</p>
      <p className="text-xs text-zinc-400">Registro atual: {PONTO_LABELS[baseline.tipo]} · {displayTime(baseline.data_hora)}. Foto e GPS serão preservados.</p>
      {mode === 'delete' && <p className="text-sm text-amber-300">O ponto deixará de contar na jornada e no banco de horas. O registro original, foto, GPS e motivo serão preservados no histórico de exclusão.</p>}
      {loading && <p role="status">Conferindo permissão e versão do ponto…</p>}
      {error && <p role="alert" className="text-sm text-amber-300 border border-amber-500/30 rounded-xl p-3">{error}</p>}
      <fieldset disabled={loading || saving || !revision} className="space-y-4 disabled:opacity-50">
        {mode === 'adjust' && <><label className="block text-sm">Data e horário (São Paulo)<input type="datetime-local" step="1" required value={dateTime} onChange={e => setDateTime(e.target.value)} className="block mt-1 w-full min-h-11 p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base" /></label>
        <label className="block text-sm">Tipo de batida<select value={tipo} onChange={e => setTipo(e.target.value as PontoTipo)} className="block mt-1 w-full min-h-11 p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base">{Object.entries(PONTO_LABELS).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="block text-sm">Restaurante (opcional)<select value={clientId} onChange={e => setClientId(e.target.value)} className="block mt-1 w-full min-h-11 p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base"><option value="">Sem restaurante</option>{clients.map(client => <option key={client.id} value={client.id}>{client.nome}</option>)}</select></label>
        </>}
        <label className="block text-sm">Motivo obrigatório<textarea required minLength={3} maxLength={2000} rows={3} value={motivo} onChange={e => setMotivo(e.target.value)} className="block mt-1 w-full p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base" /></label>
        <button type="submit" className="w-full min-h-11 rounded-lg bg-[var(--ui-accent)] text-black font-bold">{saving ? 'Confirmando…' : mode === 'delete' ? 'Confirmar exclusão com histórico' : 'Salvar ajuste'}</button>
      </fieldset>
      {history.length > 0 && <section className="space-y-2"><h3 className="font-bold text-sm">Histórico de ajustes</h3>{history.map((item,index) => <div key={index} className="text-xs p-3 border border-[var(--ui-border)] rounded-lg space-y-1"><strong>{item.autor_nome} · {displayTime(item.em)}</strong><p>{item.antes ? `${PONTO_LABELS[item.antes.tipo]}: ${displayTime(item.antes.data_hora)}` : 'Batida ausente'} → {item.depois ? `${PONTO_LABELS[item.depois.tipo]}: ${displayTime(item.depois.data_hora)}` : 'Ponto excluído'}</p><p className="whitespace-pre-wrap">{item.motivo}</p></div>)}</section>}
    </form>
  </div>;
}
