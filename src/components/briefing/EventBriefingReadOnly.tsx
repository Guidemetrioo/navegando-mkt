'use client';

import { useRef, useState } from 'react';
import type { EventItem } from '@/types/database';
import { useAgenda } from '@/context/AgendaContext';
import {
  buildBriefingDocumentData,
  loadEventBriefingDrafts,
  serializeDraftsToRaw,
  type EditableVideoDraft,
} from '@/lib/briefing-document';
import {
  BriefingDocumentPages,
  BriefingPdfFileCard,
  BriefingPdfViewerModal,
  downloadBriefingBlob,
  generateBriefingPdfBlob,
} from './BriefingStandardDocument';
import { AlertCircle, Pencil, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import type { BriefingCategoryMode } from '@/lib/briefing-document';
import {
  getEventBriefingAdjustment,
  getEventBriefingApprover,
  getEventBriefingEditor,
  isBriefingValidator,
  isEventBriefingApproved,
} from '@/lib/briefing-validation';

/**
 * Na Agenda (ao clicar no compromisso):
 * - Briefing de Gravação: apenas visualização do arquivo PDF padrão (somente leitura);
 * - Briefing de Edição: único briefing editável diretamente na Agenda.
 */
export function EventBriefingReadOnly({ event }: { event: EventItem }) {
  const { clients, employees, loggedEmployeeId, isViewerOnly, saveEvent, toast } = useAgenda();
  const currentMember = employees.find((e) => e.id === loggedEmployeeId) || null;
  const canValidateBriefing = isBriefingValidator(currentMember, loggedEmployeeId);
  const validatorName = currentMember?.nome?.trim() || 'Gabriela / Larissa';
  const clientObj = event.client || clients.find((c) => c.id === event.client_id);
  const canEditEdicao = Boolean(loggedEmployeeId) && !isViewerOnly;

  const [viewerOpen, setViewerOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [renderExportDom, setRenderExportDom] = useState(false);
  const exportContainerRef = useRef<HTMLDivElement>(null);
  const [adjustModeOpen, setAdjustModeOpen] = useState<BriefingCategoryMode | null>(null);
  const [adjustText, setAdjustText] = useState('');

  const [edicaoDrafts, setEdicaoDrafts] = useState<EditableVideoDraft[]>(() =>
    loadEventBriefingDrafts(event, 'edicao')
  );
  const [trackedEventKey, setTrackedEventKey] = useState(
    `${event.id}:${event.briefing_edicao || ''}:${(event.briefing_edicao_videos || []).length}`
  );
  const currentEventKey = `${event.id}:${event.briefing_edicao || ''}:${(event.briefing_edicao_videos || []).length}`;
  if (trackedEventKey !== currentEventKey) {
    setTrackedEventKey(currentEventKey);
    setEdicaoDrafts(loadEventBriefingDrafts(event, 'edicao'));
  }

  const videoDoc = buildBriefingDocumentData(event, {
    clientName: clientObj?.nome,
    mode: 'video',
  });
  const videoWritten = videoDoc.items.length > 0;

  const edicaoWritten = edicaoDrafts.some(
    (video) =>
      video.titulo.trim() ||
      video.roteiro.trim() ||
      video.refUrl.trim() ||
      video.refsExtras?.some((ref) => ref.url.trim())
  );

  const handleDownloadPdf = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setRenderExportDom(true);
    try {
      await new Promise((r) => setTimeout(r, 180));
      const container = exportContainerRef.current;
      if (!container) throw new Error('Container do documento indisponível.');
      const blob = await generateBriefingPdfBlob(container);
      downloadBriefingBlob(blob, videoDoc.fileName);
      toast(`Documento "${videoDoc.fileName}" baixado no padrão Navegando MKT!`, 'success');
    } catch (e) {
      toast(
        'Não foi possível gerar o PDF: ' + (e instanceof Error ? e.message : String(e)),
        'error'
      );
    } finally {
      setIsDownloading(false);
      setRenderExportDom(false);
    }
  };

  const handleUpdateEdicaoCard = (id: string, patch: Partial<EditableVideoDraft>) => {
    setEdicaoDrafts((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  };

  const handleAddEdicaoCard = () => {
    setEdicaoDrafts((prev) => [
      ...prev,
      {
        id: `edicao-${prev.length + 1}-${Date.now()}`,
        titulo: '',
        formato: 'Automático',
        roteiro: '',
        refRotulo: 'Referência',
        refUrl: '',
      },
    ]);
  };

  const handleRemoveEdicaoCard = (id: string) => {
    setEdicaoDrafts((prev) => (prev.length > 1 ? prev.filter((v) => v.id !== id) : prev));
  };

  const handleSaveEdicao = () => {
    if (!event.id || !canEditEdicao) return;
    const raw = serializeDraftsToRaw(edicaoDrafts);
    const cleanedVideos = edicaoDrafts
      .filter(
        (v) =>
          v.titulo.trim() ||
          v.roteiro.trim() ||
          v.refUrl.trim() ||
          Boolean(v.refsExtras?.some((r) => r.url.trim()))
      )
      .map((v) => ({
        titulo: v.titulo,
        formato: v.formato || 'Automático',
        roteiro: v.roteiro,
        refRotulo: v.refRotulo,
        refUrl: v.refUrl,
        ...(v.modeloEditoraId ? { modeloEditoraId: v.modeloEditoraId } : {}),
        ...(v.aprovado !== undefined ? { aprovado: v.aprovado } : {}),
        ...(v.aprovadoPor ? { aprovadoPor: v.aprovadoPor } : {}),
        ...(v.aprovadoEm ? { aprovadoEm: v.aprovadoEm } : {}),
        ...(v.refsExtras?.length ? { refsExtras: v.refsExtras } : {}),
      }));

    const hadPendingAdjustment = Boolean(event.briefing_edicao_ajuste_solicitado && raw);
    const editorName = currentMember?.nome?.trim() || null;

    try {
      const res = saveEvent(
        {
          ...event,
          briefing_edicao: raw || null,
          briefing_edicao_videos: cleanedVideos,
          ...(editorName
            ? {
                briefing_edicao_editado_por: editorName,
                briefing_edicao_editado_em: new Date().toISOString(),
              }
            : {}),
          ...(hadPendingAdjustment
            ? {
                briefing_edicao_aprovado: false,
                briefing_edicao_ajuste_solicitado: false,
                briefing_edicao_ajuste_texto: null,
                briefing_edicao_ajuste_por: null,
                briefing_edicao_ajuste_em: null,
              }
            : {}),
        },
        true
      );
      if (res.success) {
        toast(
          hadPendingAdjustment
            ? 'Briefing de edição ajustado e enviado para validação!'
            : 'Briefing de edição salvo!',
          'success'
        );
      }
    } catch {
      // Erro já exibido pelo AgendaContext
    }
  };

  const handleToggleValidate = (mode: BriefingCategoryMode) => {
    if (!canValidateBriefing || !event.id) return;
    const currentlyApproved = isEventBriefingApproved(event, mode);
    const nextApproved = !currentlyApproved;
    const nowIso = new Date().toISOString();
    const updated: EventItem =
      mode === 'edicao'
        ? {
            ...event,
            briefing_edicao_aprovado: nextApproved,
            briefing_edicao_videos: (event.briefing_edicao_videos || []).map((v) => ({
              ...v,
              aprovado: nextApproved,
              aprovadoPor: nextApproved ? validatorName : undefined,
              aprovadoEm: nextApproved ? nowIso : undefined,
            })),
            ...(nextApproved
              ? {
                  briefing_edicao_ajuste_solicitado: false,
                  briefing_edicao_ajuste_texto: null,
                  briefing_edicao_ajuste_por: null,
                  briefing_edicao_ajuste_em: null,
                }
              : {}),
          }
        : {
            ...event,
            briefing_aprovado: nextApproved,
            briefing_aprovado_por: nextApproved ? validatorName : null,
            briefing_aprovado_em: nextApproved ? nowIso : null,
            briefing_videos: (event.briefing_videos || []).map((v) => ({
              ...v,
              aprovado: nextApproved,
              aprovadoPor: nextApproved ? validatorName : undefined,
              aprovadoEm: nextApproved ? nowIso : undefined,
            })),
            ...(nextApproved
              ? {
                  briefing_ajuste_solicitado: false,
                  briefing_ajuste_texto: null,
                  briefing_ajuste_por: null,
                  briefing_ajuste_em: null,
                }
              : {}),
          };

    const res = saveEvent(updated, true);
    if (res.success) {
      if (nextApproved && adjustModeOpen === mode) {
        setAdjustModeOpen(null);
      }
      toast(
        nextApproved
          ? `Briefing validado por ${validatorName}!`
          : 'Validação removida do briefing.',
        'success'
      );
    }
  };

  const handleSaveAdjustment = (mode: BriefingCategoryMode) => {
    if (!canValidateBriefing || !event.id) return;
    const trimmed = adjustText.trim();
    if (!trimmed) {
      toast('Escreva o que precisa ser ajustado antes de salvar.', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const updated: EventItem =
      mode === 'edicao'
        ? {
            ...event,
            briefing_edicao_aprovado: false,
            briefing_edicao_ajuste_solicitado: true,
            briefing_edicao_ajuste_texto: trimmed,
            briefing_edicao_ajuste_por: validatorName,
            briefing_edicao_ajuste_em: nowIso,
          }
        : {
            ...event,
            briefing_aprovado: false,
            briefing_aprovado_por: null,
            briefing_aprovado_em: null,
            briefing_ajuste_solicitado: true,
            briefing_ajuste_texto: trimmed,
            briefing_ajuste_por: validatorName,
            briefing_ajuste_em: nowIso,
          };

    const res = saveEvent(updated, true);
    if (res.success) {
      setAdjustModeOpen(null);
      toast(`Ajuste solicitado por ${validatorName}!`, 'success');
    }
  };

  const renderValidationSection = (mode: BriefingCategoryMode) => {
    const approved = isEventBriefingApproved(event, mode);
    const approver = getEventBriefingApprover(event, mode);
    const adjustment = getEventBriefingAdjustment(event, mode);
    const editor = getEventBriefingEditor(event, mode);
    const isPanelOpen = adjustModeOpen === mode;

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {approved && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/50">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{approver ? `Validado • ${approver}` : 'Validado'}</span>
              </span>
            )}
            {!approved && adjustment.requested && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/50">
                <Pencil className="w-3 h-3" />
                <span>Ajuste Solicitado</span>
              </span>
            )}
            {editor.by && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--ui-surface)] text-zinc-300 border border-[var(--ui-border)]">
                <Pencil className="w-3 h-3 text-[var(--ui-accent)]" />
                <span>Editado por {editor.by}</span>
              </span>
            )}
          </div>

          {canValidateBriefing && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleValidate(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer transition-all ${
                  approved
                    ? 'bg-[#38bdf8] text-black hover:bg-sky-300'
                    : 'bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 text-[#38bdf8] border border-[#38bdf8]/40'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{approved ? 'Validado ✓' : 'Validar Briefing'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isPanelOpen) {
                    setAdjustModeOpen(null);
                  } else {
                    setAdjustText(adjustment.text);
                    setAdjustModeOpen(mode);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer transition-all ${
                  isPanelOpen || adjustment.requested
                    ? 'bg-amber-500 text-black hover:bg-amber-400'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ajustar</span>
              </button>
            </div>
          )}
        </div>

        {canValidateBriefing && isPanelOpen && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3 space-y-2.5 animate-in fade-in slide-in-from-top-2 duration-200">
            <textarea
              rows={3}
              autoFocus
              value={adjustText}
              onChange={(e) => setAdjustText(e.target.value)}
              placeholder="Escreva o que precisa ser ajustado..."
              className="w-full rounded-lg border border-amber-500/40 bg-[var(--ui-surface)] px-3 py-2 text-xs sm:text-sm text-foreground"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustModeOpen(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--ui-border)] text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSaveAdjustment(mode)}
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Ajuste</span>
              </button>
            </div>
          </div>
        )}

        {adjustment.requested && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-500/45 p-3 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                Ajuste solicitado{adjustment.by ? ` por ${adjustment.by}` : ''}
              </p>
              <p className="text-xs sm:text-sm text-foreground whitespace-pre-wrap break-words">
                {adjustment.text}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="Consulta e edição de briefing na agenda" className="flex flex-col gap-5 py-2">
      <p className="text-xs text-[var(--ui-muted)]">
        Na agenda, o <strong>Briefing de gravação</strong> é exibido apenas como arquivo PDF para consulta; apenas o{' '}
        <strong>Briefing de edição</strong> pode ser editado diretamente aqui.
      </p>

      {/* Briefing de Gravação (somente leitura: arquivo PDF padrão) */}
      <div className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-sm">Briefing de gravação</h4>
          <span className={videoWritten ? 'text-xs text-emerald-400' : 'text-xs text-amber-300'}>
            {videoWritten ? 'Escrito' : 'Não escrito'}
          </span>
        </div>

        <BriefingPdfFileCard
          doc={videoDoc}
          onOpen={() => setViewerOpen(true)}
          onDownloadPdf={handleDownloadPdf}
          isDownloading={isDownloading}
        />

        {renderValidationSection('video')}
      </div>

      {/* Briefing de Edição (editável na Agenda) */}
      <div className="rounded-xl border border-purple-500/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-sm text-purple-300">Briefing de edição</h4>
          <span className={edicaoWritten ? 'text-xs text-emerald-400' : 'text-xs text-amber-300'}>
            {edicaoWritten ? 'Escrito' : 'Não escrito'}
          </span>
        </div>

        {renderValidationSection('edicao')}

        <div className="flex flex-col gap-3">
          {edicaoDrafts.map((video, index) => (
            <article key={video.id} className="rounded-xl bg-[var(--ui-raised)] border border-[var(--ui-border)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-purple-300">
                  Edição do Vídeo {String(index + 1).padStart(2, '0')}
                </span>
                {canEditEdicao && edicaoDrafts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveEdicaoCard(video.id)}
                    className="text-xs text-zinc-400 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <input
                type="text"
                readOnly={!canEditEdicao}
                disabled={!canEditEdicao}
                value={video.titulo}
                onChange={(e) => handleUpdateEdicaoCard(video.id, { titulo: e.target.value })}
                placeholder={`Título do Vídeo ${index + 1} (opcional)`}
                className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs sm:text-sm text-foreground read-only:opacity-80"
              />

              <textarea
                rows={4}
                readOnly={!canEditEdicao}
                disabled={!canEditEdicao}
                value={video.roteiro}
                onChange={(e) => handleUpdateEdicaoCard(video.id, { roteiro: e.target.value })}
                placeholder="Descreva cortes, gancho, trilha, legenda e orientações de edição..."
                className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-2 text-xs sm:text-sm text-foreground leading-relaxed resize-y read-only:opacity-80"
              />

              <input
                type="url"
                readOnly={!canEditEdicao}
                disabled={!canEditEdicao}
                value={video.refUrl}
                onChange={(e) => handleUpdateEdicaoCard(video.id, { refUrl: e.target.value })}
                placeholder="Link de referência ou pasta de brutos (https://...)"
                className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-foreground read-only:opacity-80"
              />
            </article>
          ))}
        </div>

        {canEditEdicao && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddEdicaoCard}
              className="px-3 py-2 rounded-xl border border-dashed border-purple-400/60 text-purple-300 hover:bg-purple-500/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar card</span>
            </button>

            <button
              type="button"
              onClick={handleSaveEdicao}
              className={`px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow-md cursor-pointer ${
                event.briefing_edicao_ajuste_solicitado
                  ? 'bg-amber-500 hover:bg-amber-400 text-black'
                  : 'bg-purple-500 hover:bg-purple-600 text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {event.briefing_edicao_ajuste_solicitado
                  ? 'Ajustar Briefing de Edição'
                  : 'Salvar Briefing de Edição'}
              </span>
            </button>
          </div>
        )}
      </div>

      <BriefingPdfViewerModal
        open={viewerOpen}
        doc={videoDoc}
        onClose={() => setViewerOpen(false)}
        onDownloadPdf={handleDownloadPdf}
        isDownloading={isDownloading}
      />

      {renderExportDom && (
        <div
          ref={exportContainerRef}
          aria-hidden="true"
          style={{ position: 'fixed', left: -99999, top: 0, pointerEvents: 'none', opacity: 1 }}
        >
          <BriefingDocumentPages doc={videoDoc} />
        </div>
      )}
    </section>
  );
}
