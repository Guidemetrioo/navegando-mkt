'use client';

import React, { useMemo, useState } from 'react';
import { useAgenda } from '@/context/AgendaContext';
import {
  analyzeClientContent,
  CRITICAL_BELOW_TARGET_PCT,
  DEFAULT_META_VIEWS_VIDEO,
  formatCompactViews,
  summarizePortfolioContent,
  type ContentEngagementStatus,
} from '@/lib/content-analytics';
import type { ReelMetric } from '@/types/database';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  Film,
  Heart,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

const STATUS_BADGE: Record<
  ContentEngagementStatus,
  { label: string; badgeClass: string }
> = {
  critico: {
    label: 'Estado Crítico',
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
  },
  atencao: {
    label: 'Abaixo da Meta',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  na_meta: {
    label: 'Na Meta',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
  },
  sem_dados: {
    label: 'Sem dados',
    badgeClass: 'bg-zinc-800 text-zinc-400 border-zinc-700',
  },
};

export function ContentAnalyticsView() {
  const { clients, reels, addReel, deleteReel, updateClient, canManage, toast } = useAgenda();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | ContentEngagementStatus>('todos');
  const [defaultTargetViews, setDefaultTargetViews] = useState<number>(DEFAULT_META_VIEWS_VIDEO);
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [editingTargetVal, setEditingTargetVal] = useState<string>('');
  const [editingHandleId, setEditingHandleId] = useState<string | null>(null);
  const [editingHandleVal, setEditingHandleVal] = useState<string>('');
  const [syncingKey, setSyncingKey] = useState<string | null>(null);

  // Formulário para registrar métrica manual / teste rápido
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualClientId, setManualClientId] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [manualPlays, setManualPlays] = useState('');
  const [manualLikes, setManualLikes] = useState('');
  const [manualComments, setManualComments] = useState('');
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().slice(0, 10));

  const activeClients = useMemo(
    () => clients.filter((c) => c.status !== 'pausado'),
    [clients]
  );

  const analyses = useMemo(() => {
    const list = activeClients.map((client) =>
      analyzeClientContent(client, reels, defaultTargetViews)
    );
    const order: Record<ContentEngagementStatus, number> = {
      critico: 0,
      atencao: 1,
      na_meta: 2,
      sem_dados: 3,
    };
    return list.sort((a, b) => {
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return a.deltaPercent - b.deltaPercent;
    });
  }, [activeClients, reels, defaultTargetViews]);

  const summary = useMemo(() => summarizePortfolioContent(analyses), [analyses]);

  const filteredAnalyses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analyses.filter((row) => {
      if (statusFilter !== 'todos' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.client.nome.toLowerCase().includes(q) ||
        row.handle.toLowerCase().includes(q)
      );
    });
  }, [analyses, search, statusFilter]);

  const handleSyncClients = async (targetList: Array<{ clientId: string; handle: string }>, key: string) => {
    if (!canManage) return;
    const valid = targetList.filter((t) => t.clientId && t.handle);
    if (valid.length === 0) {
      toast('Cadastre o @ do Instagram nos restaurantes antes de sincronizar.', 'info');
      return;
    }
    setSyncingKey(key);
    try {
      const response = await fetch('/api/content/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets: valid, resultsLimit: 8 }),
      });
      const payload = await response.json();
      if (!response.ok) {
        toast(payload?.error || 'Não foi possível sincronizar os Reels.', 'error');
        return;
      }

      const incoming = Array.isArray(payload?.reels) ? (payload.reels as Omit<ReelMetric, 'id'>[]) : [];
      const existingByMediaKey = new Map(
        reels.map((r) => [`${r.client_id}:${r.instagram_media_id}`, r])
      );

      let addedOrUpdated = 0;
      for (const item of incoming) {
        const mediaKey = `${item.client_id}:${item.instagram_media_id}`;
        const prev = existingByMediaKey.get(mediaKey);
        if (prev) {
          if (
            prev.plays === item.plays &&
            prev.likes === item.likes &&
            prev.comments === item.comments &&
            prev.thumbnail_url === item.thumbnail_url
          ) {
            continue;
          }
          deleteReel(prev.id);
        }
        addReel(item);
        addedOrUpdated++;
      }

      toast(
        addedOrUpdated > 0
          ? `${addedOrUpdated} Reel(s) atualizados com sucesso!`
          : 'Sincronizado! Nenhuma alteração nova de views.',
        'success'
      );
    } catch {
      toast('Falha de conexão ao sincronizar métricas.', 'error');
    } finally {
      setSyncingKey(null);
    }
  };

  const handleSaveTarget = (clientId: string) => {
    const num = Math.round(Number(editingTargetVal.replace(/\D/g, '')));
    if (!Number.isFinite(num) || num <= 0) {
      toast('Informe uma meta de views maior que zero.', 'error');
      return;
    }
    updateClient(clientId, { meta_views_video: num });
    setEditingTargetId(null);
    toast('Meta de views atualizada!', 'success');
  };

  const handleSaveHandle = (clientId: string) => {
    const cleaned = editingHandleVal.trim().replace(/^@+/, '');
    updateClient(clientId, { instagram_handle: cleaned ? `@${cleaned}` : undefined });
    setEditingHandleId(null);
    toast('@ do Instagram atualizado!', 'success');
  };

  const handleAddManualReel = (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === manualClientId);
    if (!client) {
      toast('Selecione o restaurante.', 'error');
      return;
    }
    const plays = Math.max(0, Math.round(Number(manualPlays) || 0));
    const likes = Math.max(0, Math.round(Number(manualLikes) || 0));
    const comments = Math.max(0, Math.round(Number(manualComments) || 0));
    const url = manualUrl.trim() || `https://www.instagram.com/${(client.instagram_handle || '').replace(/^@/, '')}/`;
    const shortMatch = url.match(/\/reel\/([^/?#]+)/i);
    const mediaId = shortMatch?.[1] || `manual-${Date.now()}`;

    addReel({
      client_id: client.id,
      instagram_media_id: mediaId,
      permalink: url,
      caption: manualCaption.trim() || 'Reel registrado manualmente',
      published_at: `${manualDate}T12:00:00.000Z`,
      plays,
      reach: plays,
      likes,
      comments,
      shares: 0,
      saved: 0,
      engagement_rate: plays > 0 ? Number((((likes + comments) / plays) * 100).toFixed(2)) : 0,
    });
    setShowManualModal(false);
    setManualUrl('');
    setManualCaption('');
    setManualPlays('');
    setManualLikes('');
    setManualComments('');
  };

  return (
    <div className="w-full flex flex-col gap-5 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-foreground font-heading flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[var(--ui-accent)]" />
            Análise de Conteúdo & Metas de Views
          </h2>
          <p className="module-intro-copy text-xs sm:text-sm text-zinc-400 mt-1">
            Acompanhe a média de visualizações dos Reels por restaurante, quanto está acima/abaixo da meta e clientes em estado crítico ({CRITICAL_BELOW_TARGET_PCT}% ou menos).
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManualClientId(activeClients[0]?.id || '');
                setShowManualModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ui-surface)] hover:bg-[var(--ui-raised)] border border-[var(--ui-border)] text-xs font-semibold text-foreground cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
              <span>Registrar Views</span>
            </button>

            <button
              type="button"
              disabled={syncingKey !== null}
              onClick={() =>
                void handleSyncClients(
                  analyses.filter((a) => a.handle).map((a) => ({ clientId: a.client.id, handle: a.handle })),
                  'all'
                )
              }
              className="gradient-cta flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-foreground shadow-md cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingKey === 'all' ? 'animate-spin' : ''}`} />
              <span>
                {syncingKey === 'all'
                  ? 'Sincronizando...'
                  : `Sincronizar @ (${summary.withHandle})`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* KPIs da Carteira */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)]">
          <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold">
            <span>Média Geral (Reels)</span>
            <Eye className="w-4 h-4 text-[var(--ui-accent)]" />
          </div>
          <div className="text-2xl font-extrabold text-foreground mt-1.5">
            {summary.overallAvgViews.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">
            {summary.withHandle} de {summary.totalClients} com @ cadastrado
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] border border-emerald-500/30">
          <div className="flex items-center justify-between text-xs text-emerald-400 font-semibold">
            <span>Batendo a Meta</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1.5">
            {summary.naMeta}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">0% ou acima da meta</div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] border border-amber-500/30">
          <div className="flex items-center justify-between text-xs text-amber-300 font-semibold">
            <span>Em Atenção</span>
            <TrendingDown className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-amber-300 mt-1.5">
            {summary.atencao}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Entre -1% e -39% da meta</div>
        </div>

        <div
          className={`p-4 rounded-2xl border ${
            summary.criticos > 0
              ? 'bg-rose-500/10 border-rose-500/50 shadow-md shadow-rose-500/10'
              : 'bg-[var(--ui-surface)] border-[var(--ui-border)]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-rose-400 font-semibold">
            <span>Estado Crítico</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-1.5">
            {summary.criticos}
          </div>
          <div className="text-[11px] text-rose-300/75 mt-0.5">
            {CRITICAL_BELOW_TARGET_PCT}% ou mais abaixo da meta
          </div>
        </div>
      </div>

      {/* Filtros + Meta Padrão */}
      <div className="p-3.5 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'todos', label: `Todos (${analyses.length})` },
              { id: 'critico', label: `Crítico (${summary.criticos})` },
              { id: 'atencao', label: `Abaixo (${summary.atencao})` },
              { id: 'na_meta', label: `Na Meta (${summary.naMeta})` },
              { id: 'sem_dados', label: `Sem dados (${summary.semDados})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === pill.id
                  ? 'bg-[var(--ui-accent)] text-white shadow-sm'
                  : 'bg-[var(--ui-raised)] text-zinc-400 hover:text-foreground border border-[var(--ui-border)]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <Target className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
            <span>Meta padrão:</span>
            <input
              type="number"
              min={100}
              step={500}
              value={defaultTargetViews}
              onChange={(e) => setDefaultTargetViews(Math.max(100, Number(e.target.value) || DEFAULT_META_VIEWS_VIDEO))}
              className="w-24 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-raised)] px-2.5 py-1 text-xs font-bold text-foreground focus:outline-none focus:border-[var(--ui-accent)]"
            />
          </label>

          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar restaurante ou @..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] text-xs text-foreground placeholder:text-zinc-500 focus:outline-none focus:border-[var(--ui-accent)]"
            />
          </div>
        </div>
      </div>

      {/* Lista de Restaurantes */}
      <div className="flex flex-col gap-3">
        {filteredAnalyses.length === 0 ? (
          <div className="p-10 text-center rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] text-sm text-zinc-400">
            Nenhum restaurante encontrado nesse filtro.
          </div>
        ) : (
          filteredAnalyses.map((row) => {
            const badge = STATUS_BADGE[row.status];
            const isExpanded = expandedClientId === row.client.id;
            const isPositive = row.deltaPercent >= 0;

            return (
              <div
                key={row.client.id}
                className={`rounded-2xl border bg-[var(--ui-surface)] transition-all ${
                  row.status === 'critico'
                    ? 'border-rose-500/45 shadow-sm shadow-rose-500/10'
                    : 'border-[var(--ui-border)]'
                }`}
              >
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Info do Restaurante e @ */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-foreground truncate">
                        {row.client.nome}
                      </h3>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                      {editingHandleId === row.client.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveHandle(row.client.id);
                          }}
                          className="inline-flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingHandleVal}
                            onChange={(e) => setEditingHandleVal(e.target.value)}
                            placeholder="@restaurante"
                            className="px-2 py-0.5 rounded-lg bg-[var(--ui-raised)] border border-[var(--ui-accent)] text-xs text-foreground w-36"
                          />
                          <button type="submit" className="text-[11px] font-bold text-emerald-400 cursor-pointer">
                            Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingHandleId(null)}
                            className="text-[11px] text-zinc-400 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </form>
                      ) : row.handle ? (
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={`https://www.instagram.com/${row.handle}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--ui-accent)] hover:underline font-medium"
                          >
                            <span>@{row.handle}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingHandleId(row.client.id);
                                setEditingHandleVal(`@${row.handle}`);
                              }}
                              className="text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                            >
                              editar @
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => {
                            setEditingHandleId(row.client.id);
                            setEditingHandleVal('');
                          }}
                          className="text-[11px] text-amber-300 hover:underline cursor-pointer disabled:cursor-default"
                        >
                          + Definir @ do Instagram
                        </button>
                      )}

                      <span>•</span>
                      <span>
                        {row.reelsCount} {row.reelsCount === 1 ? 'vídeo analisado' : 'vídeos analisados'}
                      </span>
                    </div>
                  </div>

                  {/* Métricas: Média x Meta x % */}
                  <div className="grid grid-cols-3 gap-4 sm:gap-6 items-center">
                    <div>
                      <div className="text-[10px] uppercase font-semibold text-zinc-400">Média Views</div>
                      <div className="text-base sm:text-lg font-extrabold text-foreground">
                        {row.reelsCount > 0 ? row.avgViews.toLocaleString('pt-BR') : '—'}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] uppercase font-semibold text-zinc-400">Meta</div>
                      {editingTargetId === row.client.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveTarget(row.client.id);
                          }}
                          className="flex items-center gap-1 mt-0.5"
                        >
                          <input
                            type="number"
                            autoFocus
                            min={100}
                            value={editingTargetVal}
                            onChange={(e) => setEditingTargetVal(e.target.value)}
                            className="w-20 px-1.5 py-0.5 rounded bg-[var(--ui-raised)] border border-[var(--ui-accent)] text-xs font-bold text-foreground"
                          />
                          <button type="submit" className="text-[10px] font-bold text-emerald-400 cursor-pointer">
                            OK
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => {
                            setEditingTargetId(row.client.id);
                            setEditingTargetVal(String(row.targetViews));
                          }}
                          title={canManage ? 'Clique para editar a meta deste restaurante' : undefined}
                          className="text-base sm:text-lg font-bold text-zinc-300 hover:text-[var(--ui-accent)] cursor-pointer disabled:cursor-default"
                        >
                          {formatCompactViews(row.targetViews)}
                        </button>
                      )}
                    </div>

                    <div>
                      <div className="text-[10px] uppercase font-semibold text-zinc-400">vs Meta</div>
                      {row.reelsCount === 0 ? (
                        <div className="text-sm font-semibold text-zinc-500">—</div>
                      ) : (
                        <div
                          className={`inline-flex items-center gap-1 text-sm sm:text-base font-extrabold ${
                            isPositive ? 'text-emerald-400' : row.status === 'critico' ? 'text-rose-400' : 'text-amber-300'
                          }`}
                        >
                          {isPositive ? (
                            <TrendingUp className="w-4 h-4 shrink-0" />
                          ) : (
                            <TrendingDown className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {isPositive ? `+${row.deltaPercent}%` : `${row.deltaPercent}%`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ações */}
                  <div className="flex items-center gap-2 shrink-0">
                    {canManage && row.handle && (
                      <button
                        type="button"
                        disabled={syncingKey !== null}
                        onClick={() =>
                          void handleSyncClients(
                            [{ clientId: row.client.id, handle: row.handle }],
                            row.client.id
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-[var(--ui-raised)] hover:bg-[var(--ui-border)] border border-[var(--ui-border)] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingKey === row.client.id ? 'animate-spin' : ''}`}
                        />
                        <span>Atualizar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedClientId(isExpanded ? null : row.client.id)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--ui-raised)] hover:bg-[var(--ui-border)] border border-[var(--ui-border)] text-xs font-semibold text-zinc-300 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Vídeos ({row.reelsCount})</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Lista expandida de Reels do restaurante */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-[var(--ui-border)]/70 flex flex-col gap-2">
                    {row.reels.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        Nenhum vídeo registrado ainda para este restaurante.
                      </p>
                    ) : (
                      row.reels.map((reel) => (
                        <div
                          key={reel.id}
                          className="p-3 rounded-xl bg-[var(--ui-raised)] border border-[var(--ui-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <a
                              href={reel.permalink || '#'}
                              target={reel.permalink ? '_blank' : undefined}
                              rel={reel.permalink ? 'noopener noreferrer' : undefined}
                              className="w-11 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--ui-border)] bg-[var(--ui-surface)] flex items-center justify-center relative group"
                              title="Abrir Reel no Instagram"
                            >
                              {reel.thumbnail_url ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={reel.thumbnail_url}
                                  alt={reel.caption ? reel.caption.slice(0, 60) : 'Capa do Reel'}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                  className="relative z-10 w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              ) : null}
                              <Film className="w-4 h-4 text-zinc-500 absolute -z-0 pointer-events-none" />
                            </a>

                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-foreground truncate">
                                {reel.caption || 'Reel do Instagram'}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 mt-1">
                                <span>
                                  {reel.published_at
                                    ? new Date(reel.published_at).toLocaleDateString('pt-BR')
                                    : 'Data não informada'}
                                </span>
                                {reel.permalink && (
                                  <a
                                    href={reel.permalink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[var(--ui-accent)] hover:underline"
                                  >
                                    <span>Ver no Instagram</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <span className="inline-flex items-center gap-1 font-bold text-foreground">
                              <Eye className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
                              {reel.plays.toLocaleString('pt-BR')} <span className="text-[11px] font-normal text-zinc-400">views</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-zinc-300">
                              <Heart className="w-3.5 h-3.5 text-rose-400" />
                              {reel.likes.toLocaleString('pt-BR')} <span className="text-[11px] text-zinc-400">curtidas</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-zinc-300">
                              <MessageCircle className="w-3.5 h-3.5 text-sky-400" />
                              {reel.comments.toLocaleString('pt-BR')} <span className="text-[11px] text-zinc-400">coment.</span>
                            </span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => deleteReel(reel.id)}
                                title="Remover métrica"
                                className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal de Registro Manual de Views */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/75 p-4 flex items-center justify-center">
          <form
            onSubmit={handleAddManualReel}
            className="w-full max-w-md rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Registrar Views de Reel</h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="text-xs text-zinc-400 hover:text-foreground cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-zinc-300 mb-1">Restaurante</label>
                <select
                  required
                  value={manualClientId}
                  onChange={(e) => setManualClientId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                >
                  <option value="">Selecione...</option>
                  {activeClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-zinc-300 mb-1">Views *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={manualPlays}
                    onChange={(e) => setManualPlays(e.target.value)}
                    placeholder="15000"
                    className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-300 mb-1">Curtidas</label>
                  <input
                    type="number"
                    min={0}
                    value={manualLikes}
                    onChange={(e) => setManualLikes(e.target.value)}
                    placeholder="420"
                    className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-300 mb-1">Comentários</label>
                  <input
                    type="number"
                    min={0}
                    value={manualComments}
                    onChange={(e) => setManualComments(e.target.value)}
                    placeholder="18"
                    className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-300 mb-1">Data da publicação</label>
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-300 mb-1">Link do Reel (opcional)</label>
                <input
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://www.instagram.com/reel/..."
                  className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-300 mb-1">Descrição / Gancho (opcional)</label>
                <input
                  type="text"
                  value={manualCaption}
                  onChange={(e) => setManualCaption(e.target.value)}
                  placeholder="Ex: Vídeo da chapa de picanha"
                  className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-foreground"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-4 py-2 rounded-xl border border-[var(--ui-border)] text-xs font-semibold text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="gradient-cta px-4 py-2 rounded-xl text-xs font-bold text-foreground cursor-pointer"
              >
                Salvar Métrica
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
