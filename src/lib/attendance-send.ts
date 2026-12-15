import {fetchJsonWithTimeout} from '@/lib/request-timeout';
import {isTransientSyncStatus} from '@/lib/sync-retry';
import type {PontoRegistro} from '@/types/database';
export async function sendAttendance(point:PontoRegistro,requestId:string, wait:(milliseconds:number)=>Promise<unknown> = milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds))){
 const body=JSON.stringify({requestId,changes:[{kind:'pontos',id:point.id,expected:0,data:point}]});
 for(let attempt=0;;attempt++){
  try{const {response,data}=await fetchJsonWithTimeout('/api/ponto/submit',{method:'POST',headers:{'Content-Type':'application/json'},body});
   if(!response.ok){if(isTransientSyncStatus(response.status)&&attempt<3){await wait([2000,5000,10000][attempt]);continue;}throw Object.assign(new Error(data.error||'Ponto não confirmado.'),{final:true,status:response.status});}
   const record=data.records?.find((r:{id:string;kind:string})=>r.kind==='pontos'&&r.id===point.id);
   if(!record?.data?.photo_storage_path||record.data.employee_id!==point.employee_id)throw Object.assign(new Error('A base não confirmou este ponto. Preserve a tentativa e confira o histórico.'),{final:true});
   return record.data as PontoRegistro;
  }catch(error){if((error as {final?:boolean}).final||attempt>=3)throw error;await wait([2000,5000,10000][attempt]);}
 }
}
