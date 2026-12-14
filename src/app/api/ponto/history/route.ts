import {ApiError,apiFailure,privateHeaders,requireIdentity,requireMember,signEvidence} from '@/lib/server/workspace-api';
import {scopeSnapshotForMember} from '@/lib/workspace';
import {filterPontoHistory,paginatePontoHistory} from '@/lib/ponto-history';
import {todayInSaoPaulo} from '@/lib/date-utils';
import type {PontoRegistro} from '@/types/database';
export async function GET(request:Request){try{
 const identity=await requireIdentity();const q=new URL(request.url).searchParams;const today=todayInSaoPaulo();
 const start=q.get('start')||today.slice(0,7)+'-01',end=q.get('end')||today;
 const date=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const page=Number(q.get('page')||0),size=25,employee=q.get('employee')||null,client=q.get('client')||null,type=q.get('type')||null;
 if(!date(start)||!date(end)||start>end||!Number.isSafeInteger(page)||page<0||page>100000||type&&!['entrada','almoco','retorno_almoco','saida'].includes(type))throw new ApiError(400,'Período ou página inválidos.');
 const result=await identity.supabase.rpc('agency_attendance_page',{p_start:start,p_end:end,p_employee:employee,p_client:client,p_type:type,p_page:page,p_size:size});
 let data=result.data;let compatibility=false;
 if(['PGRST202','42883'].includes(result.error?.code||'')){
  compatibility=true;const {snapshot}=await requireMember({identity,compact:true});const scoped=scopeSnapshotForMember(snapshot);const member=scoped.member;
  const manager=member.role==='dono'||member.role==='gerente'||['usr-bruna-financeiro','usr-lucas'].includes(member.employee_id);
  const all=scoped.records.filter(r=>r.kind==='pontos');const filtered=filterPontoHistory(all.map(r=>r.data as unknown as PontoRegistro),manager?'gerente':member.role,member.employee_id,{employeeId:employee||'all',clientId:client||'all',tipo:type||'all',startDate:start,endDate:end});
  const selected=paginatePontoHistory(filtered,page,size);data={total:selected.total,page:selected.page,size,records:selected.items.map(item=>all.find(r=>r.id===item.id)!)};
 }else if(result.error)throw new ApiError(result.error.code==='42501'?403:503,'Não foi possível consultar o histórico. Tente novamente.');
 const compact=await signEvidence({member:{user_id:identity.user.id,employee_id:'',role:'interno'},records:data.records},identity.supabase);
 return Response.json({...data,records:compact.records,compatibility},{headers:privateHeaders});
}catch(error){return apiFailure(error);}}
