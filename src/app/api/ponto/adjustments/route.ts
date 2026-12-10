import { ApiError, apiFailure, checkOrigin, privateHeaders, readJson, requireMember } from '@/lib/server/workspace-api';

export async function GET(request: Request) {
  try {
    const { supabase, snapshot } = await requireMember();
    const permission = await supabase.rpc('agency_can_adjust_ponto');
    if (permission.error?.code === 'PGRST202') return Response.json({ allowed: ['usr-alexandre','usr-larissa'].includes(snapshot.member.employee_id), ready: false }, { headers: privateHeaders });
    if (permission.error) throw new ApiError(503, 'Não foi possível conferir a permissão de ajuste.');
    const params = new URL(request.url).searchParams;
    if (params.has('history')) {
      const start = params.get('start') || null, end = params.get('end') || null;
      if ([start,end].some(value => value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) || (start && end && start > end)) throw new ApiError(400, 'Confira o período.');
      const result = await supabase.rpc('agency_attendance_adjustment_records', { p_history: params.get('history') !== '0', p_employee: params.get('employee') || null, p_start: start, p_end: end, p_offset: Math.max(0, Math.floor(Number(params.get('offset')) || 0)) });
      if (result.error) throw new ApiError(result.error.code === '42501' ? 403 : 503, result.error.code === '42501' ? 'Consulta não autorizada.' : 'O histórico de ajustes precisa ser ativado na base central.');
      return Response.json(result.data, { headers: privateHeaders });
    }
    const id = params.get('id');
    if (!id) return Response.json({ allowed: permission.data === true, ready: true }, { headers: privateHeaders });
    if (permission.data !== true) throw new ApiError(403, 'Ajuste de ponto restrito ao Alexandre e Larissa.');
    const result = await supabase.rpc('agency_ponto_for_adjustment', { p_id: id });
    if (result.error) throw new ApiError(result.error.code === 'P0002' ? 404 : 503, 'Não foi possível abrir esse ponto.');
    return Response.json({ allowed: true, ready: true, record: result.data }, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}

export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    const { supabase } = await requireMember();
    const body = await readJson(request) as { pointId?: unknown; revision?: unknown; dataHora?: unknown; tipo?: unknown; motivo?: unknown; requestId?: unknown; clientId?: unknown };
    if (!body || typeof body !== 'object' || typeof body.pointId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.pointId) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1 ||
      typeof body.dataHora !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.dataHora) || !Number.isFinite(Date.parse(body.dataHora)) ||
      typeof body.tipo !== 'string' || !['entrada','almoco','retorno_almoco','saida'].includes(body.tipo) ||
      typeof body.motivo !== 'string' || body.motivo.trim().length < 3 || body.motivo.length > 2000 ||
      typeof body.requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId)) throw new ApiError(400, 'Informe data, tipo e motivo do ajuste.');
    if (body.clientId != null && (typeof body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.clientId))) throw new ApiError(400, 'Restaurante inválido.');
    const result = await supabase.rpc('agency_adjust_ponto_v2', { p_id: body.pointId, p_expected: body.revision, p_data_hora: body.dataHora, p_tipo: body.tipo, p_motivo: body.motivo.trim(), p_request: body.requestId, p_client_id: body.clientId || null });
    if (result.error) {
      const code = result.error.code;
      if (code === 'PGRST202') throw new ApiError(503, 'O ajuste ainda precisa ser ativado na base central. Nenhuma alteração foi feita.');
      if (code === '42501') throw new ApiError(403, 'Apenas Alexandre e Larissa podem ajustar pontos.');
      if (['40001','23505','23514','22023'].includes(code)) throw new ApiError(409, result.error.message);
      if (code === 'P0002') throw new ApiError(404, 'Ponto não encontrado.');
      throw new ApiError(503, 'Não foi possível confirmar o ajuste. Tente novamente sem fechar esta tela.');
    }
    return Response.json(result.data, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { supabase } = await requireMember();
    const body = await readJson(request) as Record<string,unknown>;
    if (!body || typeof body.employeeId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.employeeId) ||
      (body.clientId != null && (typeof body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.clientId))) ||
      typeof body.dataHora !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.dataHora) || !Number.isFinite(Date.parse(body.dataHora)) ||
      typeof body.tipo !== 'string' || !['entrada','almoco','retorno_almoco','saida'].includes(body.tipo) || typeof body.motivo !== 'string' || body.motivo.trim().length < 3 || body.motivo.length > 2000 ||
      typeof body.requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId)) throw new ApiError(400,'Informe funcionário, data, tipo e motivo da inclusão.');
    const result = await supabase.rpc('agency_create_manual_ponto', { p_employee_id: body.employeeId, p_client_id: body.clientId || null, p_data_hora: body.dataHora, p_tipo: body.tipo, p_motivo: body.motivo.trim(), p_request: body.requestId });
    if (result.error) {
      if (result.error.code === '42501') throw new ApiError(403,'Apenas Alexandre e Larissa podem incluir batidas manuais.');
      if (['40001','23505','23514','22023'].includes(result.error.code)) throw new ApiError(409,result.error.message);
      throw new ApiError(503,'Não foi possível confirmar a inclusão na base central.');
    }
    return Response.json(result.data, { headers: privateHeaders });
  } catch(error) { return apiFailure(error); }
}

export async function DELETE(request: Request) {
 try {
  checkOrigin(request); const {supabase}=await requireMember();
  const body=await readJson(request) as Record<string,unknown>;
  if(!body||typeof body.pointId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(body.pointId)||!Number.isSafeInteger(body.revision)||Number(body.revision)<1||typeof body.motivo!=='string'||body.motivo.trim().length<3||body.motivo.length>2000||typeof body.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId))throw new ApiError(400,'Informe o ponto e o motivo da exclusão.');
  const result=await supabase.rpc('agency_delete_ponto',{p_id:body.pointId,p_expected:body.revision,p_motivo:body.motivo.trim(),p_request:body.requestId});
  if(result.error){if(result.error.code==='42501')throw new ApiError(403,'Somente Alexandre e Larissa podem apagar pontos.');if(['40001','22023'].includes(result.error.code))throw new ApiError(409,result.error.message);if(result.error.code==='P0002')throw new ApiError(404,'Ponto não encontrado.');throw new ApiError(503,'Não foi possível confirmar a exclusão na base central.');}
  return Response.json(result.data,{headers:privateHeaders});
 }catch(error){return apiFailure(error);}
}
