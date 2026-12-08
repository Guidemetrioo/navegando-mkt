'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAgenda } from '@/context/AgendaContext';
import { IS_DEMO } from '@/lib/app-mode';
import { canReadFeedback, MAX_FEEDBACK_IMAGE_BYTES, type FeedbackRecord } from '@/lib/feedback';
import { RefreshCw, Send, Upload, X } from 'lucide-react';

export function FeedbackView() {
  const { clients, loggedEmployeeId, toast } = useAgenda();
  const reviewer = canReadFeedback({ employee_id: loggedEmployeeId });
  const [clientId, setClientId] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<{ name: string; dataUrl: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const [items, setItems] = useState<FeedbackRecord[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sent, setSent] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileVersion = useRef(0);
  const operation = useRef<{ payload: string; id: string } | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async (targetPage = 0) => {
    if (!reviewer || IS_DEMO) return;
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`/api/feedback?page=${targetPage}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível consultar as solicitações.');
      setItems(result.items);
      setPage(targetPage);
      setHasMore(result.hasMore);
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'Falha ao consultar.'); }
    finally { setLoading(false); }
  }, [reviewer]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const removeScreenshot = () => {
    fileVersion.current++;
    setReading(false);
    setScreenshot(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const selectScreenshot = (file?: File) => {
    if (!file) return;
    const version = ++fileVersion.current;
    setScreenshot(null);
    setReading(false);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        file.size > MAX_FEEDBACK_IMAGE_BYTES) {
      if (fileInput.current) fileInput.current.value = '';
      toast('Selecione um print PNG, JPG ou WebP de até 1 MB.', 'error');
      return;
    }
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => {
      if (version !== fileVersion.current) return;
      setReading(false);
      if (typeof reader.result === 'string') setScreenshot({ name: file.name, dataUrl: reader.result });
    };
    reader.onerror = () => {
      if (version !== fileVersion.current) return;
      setReading(false);
      toast('Não foi possível ler o print. Selecione novamente.', 'error');
    };
    reader.readAsDataURL(file);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !clientId || !description.trim() || !screenshot) return;
    if (IS_DEMO) { toast('Entre no sistema conectado para enviar seu feedback.', 'info'); return; }
    const fields = { clientId, description: description.trim(), screenshot };
    const payload = JSON.stringify(fields);
    if (operation.current?.payload !== payload) operation.current = { payload, id: crypto.randomUUID() };
    inFlight.current = true;
    setSending(true);
    setSent(false);
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, id: operation.current.id }),
      });
      const result = await response.json();
      if (!response.ok || !result.saved) throw new Error(result.error || 'O envio não foi confirmado.');
      setClientId('');
      setDescription('');
      removeScreenshot();
      operation.current = null;
      setSent(true);
      toast('Feedback recebido. O desenvolvedor poderá consultar a solicitação.', 'success');
      if (reviewer) void load(0);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Não foi possível enviar. Seu formulário foi preservado.', 'error');
    } finally { inFlight.current = false; setSending(false); }
  };

  const fieldClass = 'w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[var(--ui-accent)]';
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-12">
      <header>
        <h2 className="text-xl font-extrabold sm:text-2xl">Feedback do sistema</h2>
        <p className="module-intro-copy mt-2 text-sm text-[var(--ui-muted)]">Informe o problema e anexe um print. Somente o desenvolvedor poderá consultar as solicitações enviadas.</p>
      </header>
      <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 sm:p-6">
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="feedback-client" className="text-sm font-bold">Restaurante</label>
            <select id="feedback-client" required value={clientId} onChange={e => { setClientId(e.target.value); setSent(false); }} className={fieldClass}>
              <option value="">Selecione o restaurante</option>
              {[...clients].sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(client => <option key={client.id} value={client.id}>{client.nome}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="feedback-description" className="text-sm font-bold">Descrição do problema</label>
            <textarea id="feedback-description" required maxLength={10000} rows={5} value={description}
              onChange={e => { setDescription(e.target.value); setSent(false); }}
              placeholder="Conte o que você tentou fazer e qual erro apareceu." className={fieldClass + ' resize-y'} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="feedback-screenshot" className="text-sm font-bold">Print do problema</label>
            <input ref={fileInput} id="feedback-screenshot" type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => selectScreenshot(e.target.files?.[0])} className={fieldClass} aria-describedby="feedback-file-help" />
            <p id="feedback-file-help" className="text-xs text-[var(--ui-muted)]">PNG, JPG ou WebP de até 1 MB.</p>
            {reading && <p role="status" className="text-sm">Lendo print...</p>}
            {screenshot && <div className="rounded-xl border border-[var(--ui-border)] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={screenshot.dataUrl} alt="Prévia do print selecionado" className="mx-auto max-h-64 max-w-full rounded-lg object-contain" />
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="truncate text-xs">{screenshot.name}</span>
                <button type="button" onClick={removeScreenshot} className="flex items-center gap-1 text-sm text-[var(--ui-accent)]"><X className="h-4 w-4" />Remover</button>
              </div>
            </div>}
          </div>
          <button type="submit" disabled={reading || sending || !clientId || !description.trim() || !screenshot || IS_DEMO}
            className="gradient-cta flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50">
            {sending ? <Upload className="h-4 w-4 animate-pulse" /> : <Send className="h-4 w-4" />}
            {sending ? 'Enviando...' : 'Enviar feedback'}
          </button>
        </fieldset>
        {sent && <p role="status" className="text-sm text-emerald-400">Feedback enviado para o suporte técnico.</p>}
        {IS_DEMO && <p className="text-sm text-[var(--ui-muted)]">O envio está disponível no sistema conectado à base central.</p>}
      </form>
      {reviewer && <section aria-label="Solicitações recebidas" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold">Solicitações recebidas</h3>
          <button type="button" disabled={loading} onClick={() => void load(page)} className="flex min-h-11 items-center gap-2 text-sm text-[var(--ui-accent)]">
            <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} />Atualizar
          </button>
        </div>
        {loadError && <p role="alert" className="text-sm text-rose-400">{loadError}</p>}
        {loading ? <p role="status">Carregando solicitações...</p> : !loadError && items.length === 0
          ? <p className="text-sm text-[var(--ui-muted)]">Nenhuma solicitação recebida.</p>
          : items.map(item => <article key={item.id} className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 sm:p-5">
            <h4 className="font-bold">{item.client_name}</h4>
            <p className="mt-1 text-xs text-[var(--ui-muted)]">{item.employee_name} · {new Date(item.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p>
            <p className="my-4 whitespace-pre-wrap break-words text-sm leading-relaxed">{item.description}</p>
            <a href={`/api/feedback/${item.id}/screenshot`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--ui-accent)]">Abrir print</a>
          </article>)}
        <div className="flex items-center justify-between gap-3 text-sm">
          <button type="button" disabled={loading || page === 0} onClick={() => void load(page - 1)} className="min-h-11 disabled:opacity-40">Anterior</button>
          <span>Página {page + 1}</span>
          <button type="button" disabled={loading || !hasMore} onClick={() => void load(page + 1)} className="min-h-11 disabled:opacity-40">Próxima</button>
        </div>
      </section>}
    </div>
  );
}
