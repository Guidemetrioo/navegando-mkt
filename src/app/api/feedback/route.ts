import { canReadFeedback, FEEDBACK_PAGE_SIZE, validateFeedbackInput } from '@/lib/feedback';
import { decodeFeedbackImage } from '@/lib/server/feedback-image';
import { ApiError, apiFailure, checkOrigin, privateHeaders, readJson, requireMember } from '@/lib/server/workspace-api';

export async function GET(request: Request) {
  try {
    const { supabase, snapshot } = await requireMember();
    if (!canReadFeedback(snapshot.member)) throw new ApiError(403, 'Somente o desenvolvedor pode consultar as solicitações.');
    const page = Number(new URL(request.url).searchParams.get('page') || '0');
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new ApiError(400, 'Página inválida.');
    const start = page * FEEDBACK_PAGE_SIZE;
    const { data, error } = await supabase.from('agency_feedback')
      .select('id,employee_id,employee_name,client_id,client_name,description,screenshot_name,created_at')
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(start, start + FEEDBACK_PAGE_SIZE);
    if (error) throw new ApiError(503, 'Não foi possível consultar os feedbacks. Confira a atualização 010 da base.');
    return Response.json({ items: data.slice(0, FEEDBACK_PAGE_SIZE), hasMore: data.length > FEEDBACK_PAGE_SIZE }, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { supabase } = await requireMember();
    let input;
    try {
      input = validateFeedbackInput(await readJson(request));
      decodeFeedbackImage(input.screenshot.dataUrl);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, error instanceof Error ? error.message : 'Dados inválidos.');
    }
    const { data, error } = await supabase.rpc('agency_feedback_submit', {
      p_id: input.id, p_client_id: input.clientId, p_description: input.description,
      p_screenshot_name: input.screenshot.name, p_screenshot_data_url: input.screenshot.dataUrl,
    });
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'Sua conta não pode enviar feedback.');
      if (['22023','23505'].includes(error.code)) throw new ApiError(409, 'Este envio já foi utilizado com outro conteúdo. Confira antes de repetir.');
      if (error.code === 'P0001') throw new ApiError(422, error.message);
      throw new ApiError(503, 'O envio não foi confirmado. Preserve o formulário e tente novamente. Confira a atualização 010 da base.');
    }
    if (data !== input.id) throw new ApiError(503, 'A confirmação do envio não foi recebida. Preserve o formulário.');
    return Response.json({ saved: true, id: input.id }, { headers: privateHeaders });
  } catch (error) { return apiFailure(error); }
}
