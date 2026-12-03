import { canReadFeedback } from '@/lib/feedback';
import { decodeFeedbackImage } from '@/lib/server/feedback-image';
import { ApiError, apiFailure, privateHeaders, requireMember } from '@/lib/server/workspace-api';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase, snapshot } = await requireMember();
    if (!canReadFeedback(snapshot.member)) throw new ApiError(403, 'Acesso restrito ao desenvolvedor.');
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, 'Identificador inválido.');
    const { data, error } = await supabase.from('agency_feedback').select('screenshot_data_url').eq('id', id).maybeSingle();
    if (error) throw new ApiError(503, 'Não foi possível abrir o print.');
    if (!data) throw new ApiError(404, 'Print não encontrado.');
    const image = decodeFeedbackImage(data.screenshot_data_url);
    return new Response(new Uint8Array(image.bytes), { headers: {
      ...privateHeaders, 'Content-Type': image.contentType,
      'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    } });
  } catch (error) { return apiFailure(error); }
}
