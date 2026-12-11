import {ApiError,apiFailure,checkOrigin,privateHeaders,readJson,requireActiveIdentity} from '@/lib/server/workspace-api';
export async function GET(request:Request){
 try{const {supabase}=await requireActiveIdentity();const id=new URL(request.url).searchParams.get('id');if(!id||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw new ApiError(400,'Pedido inválido.');
 const result=await supabase.rpc('agency_reimbursement_for_correction',{p_id:id});if(result.error)throw new ApiError(result.error.code==='42501'?403:503,'Não foi possível abrir esse reembolso para correção.');return Response.json(result.data,{headers:privateHeaders});}catch(error){return apiFailure(error);}
}
async function correct(request:Request,remove:boolean){
 try{checkOrigin(request);const {supabase}=await requireActiveIdentity();const b=await readJson(request) as Record<string,unknown>;
 if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(b.id)||!Number.isSafeInteger(b.revision)||Number(b.revision)<1||typeof b.motivo!=='string'||b.motivo.trim().length<3||b.motivo.length>2000||typeof b.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.requestId))throw new ApiError(400,'Informe o motivo da correção.');
 if(!remove&&(typeof b.valor!=='number'||!Number.isFinite(b.valor)||b.valor<=0||typeof b.descricao!=='string'||!b.descricao.trim()))throw new ApiError(400,'Confira valor e descrição.');
 const result=await supabase.rpc('agency_correct_reimbursement',{p_id:b.id,p_expected:b.revision,p_delete:remove,p_valor:remove?null:b.valor,p_descricao:remove?null:b.descricao,p_motivo:b.motivo.trim(),p_request:b.requestId});
 if(result.error){if(result.error.code==='42501')throw new ApiError(403,'Você pode corrigir somente seus próprios pedidos pendentes.');if(['40001','23514','22023'].includes(result.error.code))throw new ApiError(409,result.error.message);if(result.error.code==='P0002')throw new ApiError(404,'Pedido não encontrado.');throw new ApiError(503,'Não foi possível confirmar a correção na base central.');}
 return Response.json(result.data,{headers:privateHeaders});}catch(error){return apiFailure(error);}
}
export async function PATCH(request:Request){return correct(request,false);}
export async function DELETE(request:Request){return correct(request,true);}
