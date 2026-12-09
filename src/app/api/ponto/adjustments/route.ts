import { ApiError, apiFailure, checkOrigin, privateHeaders, readJson, requireMember } from '@/lib/server/workspace-api';

export async function GET(request: Request) {
  try {
    const { supabase, snapshot } = await requireMember();
    const permission = await supabase.rpc('agency_can_adjust_ponto');
    if (permission.error?.code === 'PGRST202') return Response.json({ allowed: snapshot.member.employee_id === 'usr-alexandre', ready: false }, { headers: privateHeaders });
    if (permission.error) throw new ApiError(503, 'Não foi possível conferir a permissão de ajuste.');
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return Response.json({ allowed: permission.data === true, ready: true }, { headers: privateHeaders });
    if (permission.data !== true) throw new ApiError(403, 'Ajuste de ponto restrito ao Alexandre e RH autorizado.');
    const result = await supabase.rpc('agency_ponto_for_adjustment', { p_id: id });
    if (result.error) throw new ApiError(result.error.code === 'P0002' ? 404 : 503, 'Não foi possível abrir esse ponto.');
    return Response.json({ allowed: true, ready: true, record: result.data }, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}

export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    const { supabase } = await requireMember();
    const body = await readJson(request) as { pointId?: unknown; revision?: unknown; dataHora?: unknown; tipo?: unknown; motivo?: unknown; requestId?: unknown };
    if (!body || typeof body !== 'object' || typeof body.pointId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.pointId) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1 ||
      typeof body.dataHora !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.dataHora) || !Number.isFinite(Date.parse(body.dataHora)) ||
      typeof body.tipo !== 'string' || !['entrada','almoco','retorno_almoco','saida'].includes(body.tipo) ||
      typeof body.motivo !== 'string' || body.motivo.trim().length < 3 || body.motivo.length > 2000 ||
      typeof body.requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId)) throw new ApiError(400, 'Informe data, tipo e motivo do ajuste.');
    const result = await supabase.rpc('agency_adjust_ponto', { p_id: body.pointId, p_expected: body.revision, p_data_hora: body.dataHora, p_tipo: body.tipo, p_motivo: body.motivo.trim(), p_request: body.requestId });
    if (result.error) {
      const code = result.error.code;
      if (code === 'PGRST202') throw new ApiError(503, 'O ajuste ainda precisa ser ativado na base central. Nenhuma alteração foi feita.');
      if (code === '42501') throw new ApiError(403, 'Apenas Alexandre e RH autorizado podem ajustar pontos.');
      if (['40001','23505','23514','22023'].includes(code)) throw new ApiError(409, result.error.message);
      if (code === 'P0002') throw new ApiError(404, 'Ponto não encontrado.');
      throw new ApiError(503, 'Não foi possível confirmar o ajuste. Tente novamente sem fechar esta tela.');
    }
    return Response.json(result.data, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}
