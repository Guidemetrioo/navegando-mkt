import type { Client, ReelMetric } from '@/types/database';

export const DEFAULT_META_VIEWS_VIDEO = 10_000;
export const CRITICAL_BELOW_TARGET_PCT = -40;

export type ContentEngagementStatus = 'critico' | 'atencao' | 'na_meta' | 'sem_dados';

export interface ClientContentAnalysis {
  client: Client;
  handle: string;
  reels: ReelMetric[];
  reelsCount: number;
  totalViews: number;
  avgViews: number;
  avgLikes: number;
  avgComments: number;
  targetViews: number;
  deltaViews: number;
  deltaPercent: number;
  status: ContentEngagementStatus;
  latestPublishedAt: string | null;
}

export interface PortfolioContentSummary {
  totalClients: number;
  withHandle: number;
  criticos: number;
  atencao: number;
  naMeta: number;
  semDados: number;
  overallAvgViews: number;
}

/** Normaliza @usuario ou URL de perfil do Instagram para apenas o username em minúsculas. */
export function normalizeInstagramHandle(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withoutUrl = trimmed
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@+/, '')
    .trim()
    .toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(withoutUrl) ? withoutUrl : '';
}

/** Calcula média de views, comparação com a meta da agência e estado crítico de um restaurante. */
export function analyzeClientContent(
  client: Client,
  allReels: ReelMetric[],
  defaultTargetViews: number = DEFAULT_META_VIEWS_VIDEO
): ClientContentAnalysis {
  const handle = normalizeInstagramHandle(client.instagram_handle);
  const clientReels = allReels
    .filter((r) => r.client_id === client.id)
    .sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''));

  const reelsCount = clientReels.length;
  const targetViews =
    typeof client.meta_views_video === 'number' && client.meta_views_video > 0
      ? Math.round(client.meta_views_video)
      : Math.max(1, Math.round(defaultTargetViews));

  const totalViews = clientReels.reduce((acc, r) => acc + Math.max(0, Number(r.plays) || 0), 0);
  const totalLikes = clientReels.reduce((acc, r) => acc + Math.max(0, Number(r.likes) || 0), 0);
  const totalComments = clientReels.reduce((acc, r) => acc + Math.max(0, Number(r.comments) || 0), 0);

  const avgViews = reelsCount > 0 ? Math.round(totalViews / reelsCount) : 0;
  const avgLikes = reelsCount > 0 ? Math.round(totalLikes / reelsCount) : 0;
  const avgComments = reelsCount > 0 ? Math.round(totalComments / reelsCount) : 0;

  const deltaViews = reelsCount > 0 ? avgViews - targetViews : 0;
  const deltaPercent =
    reelsCount > 0 && targetViews > 0
      ? Number((((avgViews - targetViews) / targetViews) * 100).toFixed(1))
      : 0;

  let status: ContentEngagementStatus = 'sem_dados';
  if (reelsCount > 0) {
    if (deltaPercent <= CRITICAL_BELOW_TARGET_PCT) status = 'critico';
    else if (deltaPercent < 0) status = 'atencao';
    else status = 'na_meta';
  }

  return {
    client,
    handle,
    reels: clientReels,
    reelsCount,
    totalViews,
    avgViews,
    avgLikes,
    avgComments,
    targetViews,
    deltaViews,
    deltaPercent,
    status,
    latestPublishedAt: clientReels[0]?.published_at || null,
  };
}

/** Resume os indicadores da carteira de restaurantes. */
export function summarizePortfolioContent(rows: ClientContentAnalysis[]): PortfolioContentSummary {
  const withData = rows.filter((r) => r.reelsCount > 0);
  const overallAvgViews =
    withData.length > 0
      ? Math.round(withData.reduce((acc, r) => acc + r.avgViews, 0) / withData.length)
      : 0;

  return {
    totalClients: rows.length,
    withHandle: rows.filter((r) => Boolean(r.handle)).length,
    criticos: rows.filter((r) => r.status === 'critico').length,
    atencao: rows.filter((r) => r.status === 'atencao').length,
    naMeta: rows.filter((r) => r.status === 'na_meta').length,
    semDados: rows.filter((r) => r.status === 'sem_dados').length,
    overallAvgViews,
  };
}

export function formatCompactViews(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.0', '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace('.0', '')}k`;
  return String(Math.round(value));
}
