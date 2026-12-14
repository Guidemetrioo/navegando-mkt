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
    if(typeof receipt?.comprovante_storage_path==='string'){
      const path=receipt.comprovante_storage_path;
      if(!(path.startsWith(id+'/')||path.split('/')[1]===id)||! /^(?:[a-f0-9-]{36}\/)?[-a-zA-Z0-9_]+\/[a-f0-9]{64}\.(jpg|png|webp|pdf)$/.test(path))throw new ApiError(404,'Comprovante indisponível.');
      const file=await identity.supabase.storage.from('reembolso-evidencias').download(path);
      if(file.error||!file.data)throw new ApiError(503,'Não foi possível carregar o comprovante.');
      if(file.data.size>5242880)throw new ApiError(413,'Comprovante acima do limite.');
      const bytes=Buffer.from(await file.data.arrayBuffer());
      const {createHash}=await import('node:crypto');
      if(typeof receipt.comprovante_sha256!=='string'||createHash('sha256').update(bytes).digest('hex')!==receipt.comprovante_sha256)throw new ApiError(503,'A integridade do comprovante não pôde ser confirmada.');
      const ext=path.split('.').pop()!;const mime:Record<string,string>={jpg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf'};
      return new Response(bytes,{headers:{...privateHeaders,'Content-Type':mime[ext],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'",'Content-Disposition':'inline'}});
    }
    const match = typeof receipt?.comprovante_arquivo === 'string' && /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(receipt.comprovante_arquivo);
    if (!match) throw new ApiError(404, 'Comprovante não encontrado ou sem acesso.');
    return new Response(Buffer.from(match[2], 'base64'), { headers: { ...privateHeaders, 'Content-Type': match[1], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Content-Disposition': 'inline' } });
  } catch (error) { return apiFailure(error); }
}
