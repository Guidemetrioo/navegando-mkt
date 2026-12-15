import type {PontoRegistro} from '@/types/database';
import {PONTO_LABELS} from '@/lib/ponto-flow';
export function AttendancePending({point,busy,error,old,canRestart,onRetry,onRestart,onClose}:{point:PontoRegistro;busy:boolean;error:string;old:boolean;canRestart:boolean;onRetry:()=>void;onRestart:()=>void;onClose:()=>void}){
 return <section aria-label="Envio do ponto" className="flex flex-col gap-4 py-4">
  <h4 className="text-xl font-bold">{busy?'Enviando ponto':old?'Tentativa de um dia anterior':'Ponto ainda não salvo'}</h4>
  <p className="text-sm">{PONTO_LABELS[point.tipo]} · {new Date(point.data_hora).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p>
  <p role={error?'alert':'status'} className="text-sm text-amber-200">{error||'Aguardando o servidor confirmar o registro. O comprovante aparecerá somente depois da confirmação.'}</p>
  <p className="text-xs text-zinc-400">A tentativa é mantida neste aparelho enquanto aguarda envio. Você pode continuar usando as outras categorias.</p>
  {!old&&<button type="button" disabled={busy} onClick={onRetry} className="min-h-12 rounded-xl border border-amber-400/40 font-bold disabled:opacity-50">{busy?'Enviando...':'Enviar a mesma tentativa'}</button>}
  {canRestart&&<button type="button" disabled={busy} onClick={onRestart} className="min-h-12 rounded-xl border border-[var(--ui-border)]">{old?'Registrar ponto de hoje':'Voltar para corrigir a tentativa'}</button>}
  <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-[var(--ui-accent)] text-black font-bold">Continuar no sistema</button>
 </section>;
}
