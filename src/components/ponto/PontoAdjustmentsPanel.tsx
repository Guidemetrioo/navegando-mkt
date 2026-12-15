'use client';
import { useEffect, useRef, useState } from 'react';
import { useAgenda } from '@/context/AgendaContext';
import type { PontoTipo } from '@/types/database';
import { PONTO_LABELS } from '@/lib/ponto-flow';
import { todayInSaoPaulo } from '@/lib/date-utils';
import { PontoAdjustmentModal } from './PontoAdjustmentModal';

type Change = { autor_nome: string; em: string; motivo: string; antes: {tipo:PontoTipo; data_hora:string; client_id?:string|null}|null; depois: {tipo:PontoTipo; data_hora:string; client_id?:string|null}|null };
type Record = { excluido?:boolean; id:string; employee_id:string; employee_nome:string; client_id:string|null; client_nome:string|null; tipo:PontoTipo; data_hora:string; ajustes:Change[] };
const time = (value:string) => new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const field = 'block mt-1 w-full min-h-11 p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base';

export function PontoAdjustmentsPanel({canEdit}:{canEdit:boolean}) {
 const {employees,clients,pontos,loggedEmployeeId,refreshWorkspace,toast} = useAgenda();
 const [open,setOpen]=useState(false), [historyOnly,setHistoryOnly]=useState(true), [manual,setManual]=useState(false);
 const [employee,setEmployee]=useState(''), [start,setStart]=useState(''), [end,setEnd]=useState(''), [page,setPage]=useState(0);
 const [records,setRecords]=useState<Record[]>([]), [allRead,setAllRead]=useState(false), [loading,setLoading]=useState(false), [error,setError]=useState(''), [refresh,setRefresh]=useState(0);
 const [deleteMode,setDeleteMode]=useState(false);
 const [editing,setEditing]=useState<Record|null>(null);
 const [manualEmployee,setManualEmployee]=useState(''), [manualClient,setManualClient]=useState(''), [dateTime,setDateTime]=useState(`${todayInSaoPaulo()}T09:00`), [tipo,setTipo]=useState<PontoTipo>('entrada'), [reason,setReason]=useState(''), [saving,setSaving]=useState(false);
 const requestId=useRef(crypto.randomUUID());
 const pointVersions=JSON.stringify(pontos.map(p=>[p.id,p.data_hora,p.tipo,p.client_id,p.ajustes?.length]));
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  queueMicrotask(()=>{if(!controller.signal.aborted){setLoading(true);setError('');setRecords([]);}});
  const params=new URLSearchParams({history:historyOnly?'1':'0',employee,start,end,offset:String(page*50)});
  void fetch(`/api/ponto/adjustments?${params}`,{cache:'no-store',signal:controller.signal}).then(async response=>{
   const body=await response.json(); if(!response.ok)throw new Error(body.error||'Não foi possível consultar os pontos.');
   if(!controller.signal.aborted){setRecords(body.records);setAllRead(body.all_read===true);}
  }).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[open,historyOnly,employee,start,end,page,refresh,loggedEmployeeId,pointVersions]);
 const saved=async()=>{await refreshWorkspace();setRefresh(value=>value+1);toast('Ajuste confirmado com histórico e motivo.','success');};
 const create=async(event:React.FormEvent)=>{
  event.preventDefault();if(saving)return;setSaving(true);setError('');
  try {
   const response=await fetch('/api/ponto/adjustments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({employeeId:manualEmployee,clientId:manualClient||null,dataHora:new Date(`${dateTime}-03:00`).toISOString(),tipo,motivo:reason,requestId:requestId.current})});
   const body=await response.json();if(!response.ok||!body.saved)throw new Error(body.error||'Não foi possível confirmar a inclusão.');
   await saved();setManual(false);setReason('');requestId.current=crypto.randomUUID();
  }catch(error){setError(error instanceof Error?error.message:'Não foi possível confirmar a inclusão.');}finally{setSaving(false);}
 };
 return <section className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3" aria-label="Ajustes de ponto">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <button type="button" aria-expanded={open} onClick={()=>{setOpen(!open || !historyOnly);setManual(false);setHistoryOnly(true);setPage(0);}} className="min-h-11 text-sm font-semibold text-[var(--ui-accent)]">Pontos alterados</button>
   <div className="flex flex-wrap items-center gap-2">
   <button type="button" aria-label={open?'Minimizar ajustes de ponto':'Expandir ajustes de ponto'} aria-expanded={open} onClick={()=>setOpen(value=>!value)} className="min-h-11 px-3 text-xs text-[var(--ui-muted)] hover:text-[var(--ui-accent)]">{open?'Minimizar':'Expandir'}</button>
   {canEdit&&<div className="grid grid-cols-3 gap-2">
    <button type="button" onClick={()=>{setOpen(true);setManual(true);setHistoryOnly(false);setDeleteMode(false);requestId.current=crypto.randomUUID();}} className="min-h-11 px-3 text-sm text-[var(--ui-accent)]">Incluir</button>
    <button type="button" aria-label="Ajustar pontos da equipe" onClick={()=>{setOpen(true);setManual(false);setHistoryOnly(false);setDeleteMode(false);setPage(0);}} className="min-h-11 px-3 text-sm text-[var(--ui-accent)]">Ajustar</button>
    <button type="button" aria-label="Apagar pontos da equipe" onClick={()=>{setOpen(true);setManual(false);setHistoryOnly(false);setDeleteMode(true);setPage(0);}} className="min-h-11 px-3 text-sm text-rose-400">Apagar</button>
   </div>}
   </div>
  </div>
  {open&&<>
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{historyOnly?'Histórico de alterações':'Pontos da equipe'}</h2></div>
   {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}
   {canEdit&&manual&&<form onSubmit={create} className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
    <h3 className="font-semibold">Incluir batida manual</h3><p className="text-xs text-[var(--ui-muted)]">A inclusão ficará identificada no histórico, sem foto ou GPS capturados.</p>
    <fieldset disabled={saving} className="space-y-3">
     <label className="block text-sm">Funcionário<select required value={manualEmployee} onChange={e=>setManualEmployee(e.target.value)} className={field}><option value="">Selecionar funcionário</option>{employees.map(e=><option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
     <label className="block text-sm">Restaurante (opcional)<select value={manualClient} onChange={e=>setManualClient(e.target.value)} className={field}><option value="">Sem restaurante</option>{clients.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
     <label className="block text-sm">Data e horário (São Paulo)<input type="datetime-local" required step="1" value={dateTime} onChange={e=>setDateTime(e.target.value)} className={field}/></label>
     <label className="block text-sm">Tipo<select value={tipo} onChange={e=>setTipo(e.target.value as PontoTipo)} className={field}>{Object.entries(PONTO_LABELS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="block text-sm">Motivo obrigatório<textarea required minLength={3} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} className={field}/></label>
     <button className="min-h-11 px-4 rounded-lg bg-[var(--ui-accent)] text-black font-bold" type="submit">{saving?'Confirmando…':'Salvar inclusão com histórico'}</button>
    </fieldset>
   </form>}
   <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
    {(allRead||canEdit)&&<label className="text-xs">Funcionário<select value={employee} onChange={e=>{setEmployee(e.target.value);setPage(0);}} className={field}><option value="">Todos</option>{employees.map(e=><option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>}
    <label className="text-xs">Data inicial<input type="date" value={start} onChange={e=>{setStart(e.target.value);setPage(0);}} className={field}/></label>
    <label className="text-xs">Data final<input type="date" value={end} onChange={e=>{setEnd(e.target.value);setPage(0);}} className={field}/></label>
   </div>
   {loading?<p role="status" className="text-sm">Carregando pontos…</p>:records.length===0&&!error?<p className="text-sm text-[var(--ui-muted)]">Nenhum ponto encontrado neste período.</p>:records.slice(0,50).map(record=><article key={record.id} className="rounded-xl border border-[var(--ui-border)] p-3 space-y-2 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{record.employee_nome}</strong>{canEdit&&!record.excluido&&<button type="button" onClick={()=>setEditing(record)} className="min-h-11 text-[var(--ui-accent)]">{deleteMode&&!historyOnly?'Apagar ponto':'Ajustar ponto'}</button>}</div>
    <p>{PONTO_LABELS[record.tipo]} · {time(record.data_hora)} · {record.client_nome||'Sem restaurante'}</p>
    {record.ajustes.length>0&&<span className="text-xs text-amber-300">{record.excluido?'Ponto excluído':'Ponto ajustado'} · {record.ajustes.length} alteração(ões)</span>}
    {[...record.ajustes].reverse().map((change,index)=><div key={index} className="border-t border-[var(--ui-border)] pt-2 space-y-1 text-xs">
     <p><strong>{change.autor_nome}</strong> · {time(change.em)}</p>
     <p>{change.antes?`${PONTO_LABELS[change.antes.tipo]}: ${time(change.antes.data_hora)}`:'Batida não registrada'} → {change.depois?`${PONTO_LABELS[change.depois.tipo]}: ${time(change.depois.data_hora)}`:'Ponto excluído'}</p>
     {change.depois&&change.antes?.client_id!==change.depois.client_id&&<p>Restaurante: {clients.find(c=>c.id===change.antes?.client_id)?.nome||change.antes?.client_id||'Sem restaurante'} → {clients.find(c=>c.id===change.depois?.client_id)?.nome||change.depois.client_id||'Sem restaurante'}</p>}
     <p className="whitespace-pre-wrap break-words"><strong>Motivo:</strong> {change.motivo}</p>
    </div>)}
   </article>)}
   <div className="flex justify-between gap-3"><button type="button" disabled={page===0||loading} onClick={()=>setPage(value=>value-1)} className="min-h-11 disabled:opacity-40">Anterior</button><span className="self-center text-xs">Página {page+1}</span><button type="button" disabled={records.length<=50||loading} onClick={()=>setPage(value=>value+1)} className="min-h-11 disabled:opacity-40">Próxima</button></div>
  </>}
  {editing&&<PontoAdjustmentModal mode={deleteMode&&!historyOnly?'delete':'adjust'} key={editing.id} ponto={{...editing,employee:employees.find(e=>e.id===editing.employee_id)}} onClose={()=>setEditing(null)} onSaved={saved}/>}
 </section>;
}
