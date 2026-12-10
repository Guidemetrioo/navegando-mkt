'use client';
import {useEffect,useRef,useState} from 'react';
import {useAgenda} from '@/context/AgendaContext';
import type {DespesaGravacao} from '@/types/database';
const money=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const field='block mt-1 w-full min-h-11 p-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-page)] text-base';
type Correction={autor_nome:string;em:string;motivo:string;antes:{valor:number;descricao:string};depois:{valor:number;descricao:string}|null};
export function ReimbursementActions({item}:{item:DespesaGravacao}){
 const {loggedEmployeeId,canManageFinance,refreshWorkspace,toast,isViewerOnly}=useAgenda();
 const [mode,setMode]=useState<'edit'|'delete'|null>(null);
 const allowed=!isViewerOnly&&(canManageFinance||item.employee_id===loggedEmployeeId&&item.status==='pendente');
 const history=(item as DespesaGravacao&{correcoes?:Correction[]}).correcoes||[];
 return <div className="space-y-2">
  {allowed&&<div className="flex flex-wrap gap-3"><button type="button" onClick={()=>setMode('edit')} className="min-h-11 text-xs font-semibold text-[var(--ui-accent)]">Editar reembolso</button>{item.status!=='reembolsado'&&<button type="button" onClick={()=>setMode('delete')} className="min-h-11 text-xs font-semibold text-rose-400">Excluir reembolso</button>}</div>}
  {history.length>0&&<details className="text-xs"><summary className="min-h-8 cursor-pointer text-[var(--ui-accent)]">Histórico de correções ({history.length})</summary>{history.map((entry,index)=><div key={index} className="border-t border-[var(--ui-border)] pt-2 mt-2"><strong>{entry.autor_nome}</strong> · {new Date(entry.em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}<p>{money(entry.antes.valor)} → {entry.depois?money(entry.depois.valor):'Excluído'}</p><p className="whitespace-pre-wrap break-words">{entry.motivo}</p></div>)}</details>}
  {mode&&<CorrectionModal item={item} mode={mode} onClose={()=>setMode(null)} onSaved={async()=>{await refreshWorkspace();toast('Correção confirmada com histórico e financeiro atualizado.','success');}}/>}
 </div>;
}
function CorrectionModal({item,mode,onClose,onSaved}:{item:DespesaGravacao;mode:'edit'|'delete';onClose:()=>void;onSaved:()=>Promise<void>}){
 const [revision,setRevision]=useState<number|null>(null),[value,setValue]=useState(''),[description,setDescription]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const requestId=useRef(crypto.randomUUID()),dialog=useRef<HTMLFormElement>(null);
 useEffect(()=>{
  const controller=new AbortController();const previous=document.activeElement as HTMLElement|null;dialog.current?.focus();
  void fetch(`/api/reembolsos/corrections?id=${encodeURIComponent(item.id)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||'Não foi possível abrir o pedido.');if(!controller.signal.aborted){setRevision(body.revision);setValue(Number(body.data.valor).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}));setDescription(body.data.descricao);}}).catch(error=>{if(!controller.signal.aborted)setError(error.message);});
  return()=>{controller.abort();previous?.focus();};
 },[item.id]);
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(saving||!revision)return;setSaving(true);setError('');
  try{const numeric=Number(value.replace(/\./g,'').replace(',','.'));if(mode==='edit'&&(!Number.isFinite(numeric)||numeric<=0))throw new Error('Informe um valor válido.');
   const response=await fetch('/api/reembolsos/corrections',{method:mode==='delete'?'DELETE':'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id,revision,valor:numeric,descricao:description,motivo:reason,requestId:requestId.current})});const body=await response.json();if(!response.ok||!body.saved)throw new Error(body.error||'Não foi possível confirmar a correção.');await onSaved();onClose();
  }catch(error){setError(error instanceof Error?error.message:'Falha ao confirmar a correção.');}finally{setSaving(false);}
 };
 return <div className="fixed inset-0 z-[85] bg-black/75 flex items-center justify-center p-3"><form ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="reimbursement-correction-title" onSubmit={submit} onKeyDown={event=>{
  if(event.key==='Escape'&&!saving)onClose();if(event.key==='Tab'){const fields=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')||[]);const first=fields[0],last=fields[fields.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
 }} className="w-full max-w-lg max-h-[85dvh] overflow-y-auto p-5 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] space-y-4 text-sm">
  <div className="flex justify-between items-center gap-3"><h2 id="reimbursement-correction-title" className="text-lg font-bold">{mode==='delete'?'Excluir reembolso':'Editar reembolso'}</h2><button type="button" disabled={saving} onClick={onClose} className="min-h-11">Fechar</button></div>
  <p>{item.employee_nome} · Valor atual: <strong>{money(item.valor)}</strong></p>
  <p className="text-xs text-[var(--ui-muted)]">{mode==='delete'?'O pedido e seu lançamento financeiro sairão dos totais. O histórico da exclusão será preservado.':'O lançamento financeiro será corrigido junto. Comprovantes e histórico serão preservados.'}{item.status==='reembolsado'?' Esta correção não movimenta pagamentos bancários.':''}</p>
  {error&&<p role="alert" className="text-amber-300">{error}</p>}{!revision&&!error&&<p role="status">Conferindo pedido…</p>}
  <fieldset disabled={!revision||saving} className="space-y-3">
   {mode==='edit'&&<><label className="block">Novo valor (R$)<input required inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} className={field}/></label><label className="block">Descrição<textarea required value={description} onChange={e=>setDescription(e.target.value)} className={field}/></label></>}
   <label className="block">Motivo obrigatório<textarea required minLength={3} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} className={field}/></label>
   <button type="submit" className="min-h-11 w-full rounded-lg bg-[var(--ui-accent)] text-black font-bold">{saving?'Confirmando…':mode==='delete'?'Confirmar exclusão':'Salvar correção'}</button>
  </fieldset>
 </form></div>;
}
