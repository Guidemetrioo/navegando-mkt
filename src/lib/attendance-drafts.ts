import type {PontoRegistro} from '@/types/database';
import {todayInSaoPaulo} from './date-utils';
export type AttendanceDraft={point:PontoRegistro;requestId:string};
export function isOldAttendanceDraft(draft:AttendanceDraft,now=new Date()){
 const date=new Date(draft.point.data_hora);return !Number.isFinite(date.getTime())||todayInSaoPaulo(date)!==todayInSaoPaulo(now);
}
export function archiveAttendanceDraft(storage:Storage,draft:AttendanceDraft){
 // Reserve a separate, account-scoped copy before releasing the active slot.
 const archive='navegando-attendance-archive:'+draft.point.employee_id+':'+draft.requestId;
 storage.setItem(archive,JSON.stringify(draft));
 const slot='navegando-attendance:'+draft.point.employee_id;
 const active=storage.getItem(slot);if(active&&JSON.parse(active).requestId===draft.requestId)storage.removeItem(slot);
}
export async function submitPreservingDraft(storage:Storage|null,draft:AttendanceDraft,send:(point:PontoRegistro,id:string)=>Promise<PontoRegistro>,warn:(message:string)=>void){
 const slot='navegando-attendance:'+draft.point.employee_id;
 try{if(!storage)throw new Error("Storage unavailable");const previous=storage.getItem(slot);if(previous&&JSON.parse(previous).requestId!==draft.requestId)archiveAttendanceDraft(storage,JSON.parse(previous));storage.setItem(slot,JSON.stringify(draft));}
 catch{warn('Não foi possível guardar a tentativa neste navegador. Não feche a tela até a confirmação.');}
 const confirmed=await send(draft.point,draft.requestId);
 // Storage cleanup must never turn a successful server commit into a failed punch.
 try{if(storage&&JSON.parse(storage.getItem(slot)||'null')?.requestId===draft.requestId)storage.removeItem(slot);}catch{warn('Ponto confirmado. A limpeza da cópia local será tentada depois.');}
 return confirmed;
}

export function browserAttendanceStorage():Storage|null{try{return window.localStorage;}catch{return null;}}
