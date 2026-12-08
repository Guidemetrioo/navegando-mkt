import { normalizeInstagramHandle } from '@/lib/content-analytics';
import { isManager, isReadOnlyViewer } from '@/lib/workspace';
import { ApiError, apiFailure, checkOrigin, privateHeaders, readJson, requireMember } from '@/lib/server/workspace-api';
import type { ReelMetric } from '@/types/database';

interface SyncTargetInput {
  clientId: string;
  handle: string;
}

interface ApifyReelRaw {
  inputUrl?: string;
  ownerUsername?: string;
  id?: string;
  shortCode?: string;
  url?: string;
  displayUrl?: string;
  caption?: string;
  timestamp?: string;
  videoViewCount?: number;
  videoPlayCount?: number;
  playCount?: number;
  likesCount?: number;
  commentsCount?: number;
}

function asHandleFromItem(item: ApifyReelRaw): string {
  const fromInput = normalizeInstagramHandle(item.inputUrl);
  if (fromInput) return fromInput;
  return normalizeInstagramHandle(item.ownerUsername);
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { snapshot } = await requireMember();
    if (!isManager(snapshot.member.role) || isReadOnlyViewer(snapshot.member.employee_id)) {
      throw new ApiError(403, 'Somente a gestão pode sincronizar métricas automáticas do Instagram.');
    }

    const token = (process.env.APIFY_API_TOKEN || '').trim();
    if (!token) {
      throw new ApiError(
        503,
        'Integração Apify não configurada. Adicione APIFY_API_TOKEN nas variáveis de ambiente (Vercel/.env.local) para sincronizar views automaticamente pelo @ do Instagram.'
      );
    }

    const body = (await readJson(request)) as { targets?: SyncTargetInput[]; resultsLimit?: number };
    const rawTargets = Array.isArray(body?.targets) ? body.targets : [];
    const targets = rawTargets
      .map((t) => ({
        clientId: String(t?.clientId || '').trim(),
        handle: normalizeInstagramHandle(t?.handle),
      }))
      .filter((t) => t.clientId && t.handle)
      .slice(0, 30);

    if (targets.length === 0) {
      throw new ApiError(400, 'Cadastre pelo menos um @ do Instagram válido antes de sincronizar.');
    }

    const resultsLimit = Math.min(12, Math.max(3, Number(body?.resultsLimit) || 8));
    const handles = Array.from(new Set(targets.map((t) => t.handle)));
    const clientByHandle = new Map(targets.map((t) => [t.handle, t.clientId]));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55_000);
    let apifyItems: ApifyReelRaw[] = [];
    try {
      const endpoint = `https://api.apify.com/v2/acts/apify~instagram-reel-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: handles,
          resultsLimit,
        }),
        signal: controller.signal,
      });

      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '');
        throw new ApiError(
          502,
          `Falha ao consultar o provedor de métricas (${upstream.status}). ${text.slice(0, 120)}`.trim()
        );
      }

      const parsed = await upstream.json();
      apifyItems = Array.isArray(parsed) ? (parsed as ApifyReelRaw[]) : [];
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError(504, 'A sincronização com o Instagram demorou mais que o esperado. Tente com menos perfis.');
      }
      throw new ApiError(502, 'Não foi possível conectar ao provedor de métricas do Instagram.');
    } finally {
      clearTimeout(timeout);
    }

    const reels: Omit<ReelMetric, 'id'>[] = [];
    for (const item of apifyItems) {
      const handle = asHandleFromItem(item);
      const clientId = clientByHandle.get(handle);
      if (!clientId) continue;

      const plays = Math.max(
        0,
        Math.round(Number(item.videoPlayCount ?? item.videoViewCount ?? item.playCount ?? 0) || 0)
      );
      const likes = Math.max(0, Math.round(Number(item.likesCount ?? 0) || 0));
      const comments = Math.max(0, Math.round(Number(item.commentsCount ?? 0) || 0));
      const mediaId = String(item.shortCode || item.id || '').trim() || `${handle}-${reels.length + 1}`;
      const permalink =
        item.url && /^https?:\/\//i.test(item.url)
          ? item.url
          : item.shortCode
          ? `https://www.instagram.com/reel/${item.shortCode}/`
          : `https://www.instagram.com/${handle}/`;

      reels.push({
        client_id: clientId,
        instagram_media_id: mediaId,
        permalink,
        thumbnail_url: item.displayUrl || undefined,
        caption: String(item.caption || '').slice(0, 500),
        published_at: item.timestamp || new Date().toISOString(),
        plays,
        reach: plays,
        likes,
        comments,
        shares: 0,
        saved: 0,
        engagement_rate: plays > 0 ? Number((((likes + comments) / plays) * 100).toFixed(2)) : 0,
      });
    }

    return Response.json(
      {
        syncedHandles: handles.length,
        reels,
      },
      { headers: privateHeaders }
    );
  } catch (error) {
    return apiFailure(error);
  }
}
