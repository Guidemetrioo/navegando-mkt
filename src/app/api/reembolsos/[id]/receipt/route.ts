import { ApiError, apiFailure, privateHeaders, requireIdentity, requireMember } from '@/lib/server/workspace-api';
import { scopeSnapshotForMember } from '@/lib/workspace';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new ApiError(400, 'Comprovante inválido.');
    const identity = await requireIdentity();
    const result = await identity.supabase.rpc('agency_reimbursement_receipt', { p_id: id });
    let receipt = result.data as Record<string, unknown> | null;
    if (['PGRST202','42883'].includes(result.error?.code || '')) {
      const { snapshot } = await requireMember({ identity });
      receipt = scopeSnapshotForMember(snapshot).records.find(r => r.kind === 'despesas' && r.id === id)?.data || null;
    } else if (result.error) throw new ApiError(result.error.code === '42501' ? 403 : 503, 'Não foi possível consultar o comprovante.');
    const match = typeof receipt?.comprovante_arquivo === 'string' && /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(receipt.comprovante_arquivo);
    if (!match) throw new ApiError(404, 'Comprovante não encontrado ou sem acesso.');
    return new Response(Buffer.from(match[2], 'base64'), { headers: { ...privateHeaders, 'Content-Type': match[1], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Content-Disposition': 'inline' } });
  } catch (error) { return apiFailure(error); }
}
