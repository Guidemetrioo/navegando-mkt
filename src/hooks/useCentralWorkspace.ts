'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchJsonWithTimeout, RequestTimeoutError } from '@/lib/request-timeout';
import { createSyncRetry, isTransientSyncStatus } from '@/lib/sync-retry';
import { IS_DEMO, HAS_CLOUD_CONFIG } from '@/lib/app-mode';
import { createClient } from '@/lib/supabase/client';
import { validateCloudSnapshot, cloudSnapshotChanged, cloudEvidenceChanged, diffWorkspace, emptyWorkspace, mergeWorkspace, workspaceFrom } from '@/lib/workspace';
import { readPendingDrafts, archivePendingDrafts, makePendingDraft, resumableDraft } from '@/lib/pending-drafts';
import type { Change, CloudSnapshot, Member, Workspace } from '@/lib/workspace';

export type SyncStatus = 'loading' | 'saved' | 'pending' | 'error' | 'conflict' | 'recovery' | 'signed-out' | 'setup';
type RequestBatch = { requestId: string; changes: Change[]; sent: Workspace };
function download(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const link = document.createElement('a'); link.href=url; link.download=name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function useCentralWorkspace(data: Workspace, apply: (data: Workspace, member: Member | null) => void) {
  const [status,setStatus] = useState<SyncStatus>(IS_DEMO ? 'saved' : HAS_CLOUD_CONFIG ? 'loading' : 'setup');
  const [message,setMessage] = useState('');
  const [savedDraftsCount,setSavedDraftsCount]=useState(0);
  const restoredSource=useRef<{key:string;raw:string}|null>(null);
  const [tick,setTick] = useState(0);
  const draftSlot = useRef('');
  const base = useRef<CloudSnapshot|null>(null);
  const changeToken = useRef<string|null>(null);
  const latest = useRef(data);
  const pending = useRef<RequestBatch|null>(null);
  const busy = useRef(false);
  const paused = useRef(false);
  const recovery = useRef<string|null>(null);
  const epoch = useRef(0);
  const loading = useRef(false);
  const refreshRequested = useRef(false);
  const transientFailure = useRef(false);
  const automaticRetry = useMemo(() => createSyncRetry(), []);
  useEffect(() => { automaticRetry.start(); return () => automaticRetry.stop(); }, [automaticRetry]);
  useEffect(()=>{latest.current=data;},[data]);
  const draftKey = () => base.current ? `navegando-pending:${base.current.member.user_id}:${draftSlot.current}` : null;
  const saveDraft = useCallback(()=>{
    if (!draftSlot.current) draftSlot.current=crypto.randomUUID();
    const key=base.current ? `navegando-pending:${base.current.member.user_id}:${draftSlot.current}` : null; if (!key) return false;
    const draft = makePendingDraft(base.current!,latest.current,pending.current);
    if (!draft) return true;
    try { localStorage.setItem(key,JSON.stringify(draft)); return true; }
    catch { setMessage('O navegador não conseguiu preservar o rascunho. Baixe uma cópia antes de fechar esta página.'); return false; }
  },[draftSlot]);
  const load = useCallback(async():Promise<void>=>{
    if (IS_DEMO || !HAS_CLOUD_CONFIG || paused.current) return;
    if (loading.current || busy.current) {refreshRequested.current=true;return;}
    // A session refresh must not replace a draft waiting for the debounce timer.
    if(base.current && (pending.current || diffWorkspace(base.current,latest.current).length)) {refreshRequested.current=true;return;}
    automaticRetry.clear(false);
    loading.current=true;
    const version=epoch.current;
    const observed=latest.current;
    const previous=base.current;
    let retryable = true;
    try {
      const {response,data:result}=await fetchJsonWithTimeout('/api/workspace',{cache:'no-store',headers:base.current && changeToken.current ? {'If-None-Match':changeToken.current} : {}});
      if (version!==epoch.current) return;
      if (response.status===304 && base.current) {
        automaticRetry.clear(); transientFailure.current=false;
        const dirty=Boolean(pending.current || diffWorkspace(base.current,latest.current).length);
        setStatus(dirty ? 'pending' : 'saved');
        setMessage('');
        if (dirty) setTick(t=>t+1);
        return;
      }
      if (version!==epoch.current) return;
      if (response.status===401 || response.status===403) {
        automaticRetry.clear(); transientFailure.current=false;
        if (previous && diffWorkspace(previous,latest.current).length) saveDraft();
        base.current=null; pending.current=null; latest.current=emptyWorkspace(); apply(latest.current,null);
        setStatus('signed-out'); setMessage(result.error || 'Entre para continuar.'); return;
      }
      if (!response.ok) { retryable=isTransientSyncStatus(response.status); throw new Error(result.error || 'Base central indisponível.'); }
      retryable=false;
      validateCloudSnapshot(result);
      automaticRetry.clear(); transientFailure.current=false;
      changeToken.current=response.headers.get('etag');
      const snapshot=result;
      const remote=workspaceFrom(snapshot);
      const sameUser=previous?.member.user_id===snapshot.member.user_id;
      if(previous && !sameUser) {saveDraft();pending.current=null;recovery.current=null;}
      const remoteChanged=cloudSnapshotChanged(previous,snapshot);
      const evidenceChanged=cloudEvidenceChanged(previous,snapshot);
      const localDuringLoad=latest.current;
      base.current=snapshot;
      let next=sameUser ? mergeWorkspace(observed,latest.current,remote) : remote;
      let pendingChanges=diffWorkspace(snapshot,next).length;
      latest.current=next;
      if (remoteChanged || evidenceChanged || pendingChanges>0) {
        apply(next,snapshot.member);
      }
      if (!sameUser) {
        try {
          const drafts=readPendingDrafts(localStorage,snapshot.member.user_id);
          recovery.current=drafts.length?JSON.stringify({drafts}):null;setSavedDraftsCount(drafts.length);
          const restored=resumableDraft(snapshot,drafts);
          if(restored){
            restoredSource.current=drafts.find(d=>d.key===restored.key)||null;
            const prefix=`navegando-pending:${snapshot.member.user_id}:`;
            draftSlot.current=restored.key.startsWith(prefix)?restored.key.slice(prefix.length):crypto.randomUUID();
            next=mergeWorkspace(observed,localDuringLoad,restored.workspace);
            pending.current=restored.request;
            latest.current=next;apply(next,snapshot.member);
            pendingChanges=diffWorkspace(snapshot,next).length;
          }
        } catch { /* Stored drafts remain available; never freeze the workspace because of local storage. */ }
      }
      setStatus(pendingChanges || pending.current ? 'pending' : 'saved'); setMessage(''); if(remoteChanged || pendingChanges>0 || pending.current) setTick(t=>t+1);
    } catch (error) {
      if (version===epoch.current) {
        transientFailure.current=retryable;
        const scheduled=retryable && automaticRetry.schedule('read',()=>{if(version===epoch.current)void load();});
        setStatus('error'); setMessage((error instanceof Error ? error.message : 'Falha de conexão.')+(scheduled ? ' Tentando reconectar automaticamente, sem descartar seus dados.' : ' Use Tentar novamente; seus dados foram mantidos.'));
      }
    } finally { loading.current=false; if(refreshRequested.current){refreshRequested.current=false;queueMicrotask(()=>{void load();});} }
  },[apply,saveDraft,automaticRetry]);
  const flush = useCallback(async():Promise<void>=>{
    if (!base.current || busy.current || paused.current || loading.current) return;
    const session=base.current.member;
    if (!pending.current) {
      const changes=diffWorkspace(base.current,latest.current).slice(0,100);
      if (!changes.length) { setStatus('saved'); return; }
      const sent=workspaceFrom(base.current);
      for (const c of changes) {
        const rows=(sent[c.kind] as {id:string}[]).filter(row=>row.id!==c.id);
        if (c.data) rows.push(c.data as {id:string});
        (sent[c.kind] as unknown[])=rows;
      }
      pending.current={requestId:crypto.randomUUID(),changes,sent};
    }
    const batch=pending.current;
    automaticRetry.clear(false);
    busy.current=true; setStatus('pending'); saveDraft();
    const version=epoch.current;
    let retryable = true;
    const scheduleRetry = () => automaticRetry.schedule('write:'+batch.requestId,()=>{
      if(version!==epoch.current || pending.current?.requestId!==batch.requestId)return;
      paused.current=false; void flush();
    });
    try {
      const {response,data:result}=await fetchJsonWithTimeout('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:batch.requestId,changes:batch.changes})});
      if (version!==epoch.current) return;
      if (!response.ok) {
        if(response.status===401) {
          automaticRetry.clear();transientFailure.current=false;saveDraft();epoch.current++;base.current=null;pending.current=null;paused.current=false;
          latest.current=emptyWorkspace();apply(latest.current,null);setStatus('signed-out');setMessage('Sua sessão expirou. Entre novamente; o rascunho foi preservado.');return;
        }
        paused.current=true;
        setStatus([400,403,409,413,422].includes(response.status) ? 'conflict' : 'error');
        retryable=isTransientSyncStatus(response.status); transientFailure.current=retryable;
        if(!retryable)automaticRetry.clear();
        const scheduled=retryable && scheduleRetry();
        setMessage((result.error || 'A alteração não foi confirmada.')+(scheduled ? ' Tentando confirmar automaticamente a mesma operação, sem duplicar.' : ' O rascunho foi preservado.')); saveDraft(); return;
      }
      retryable=false;
      validateCloudSnapshot(result);
      automaticRetry.clear(); transientFailure.current=false;
      const snapshot=result;
      if (snapshot.member.user_id!==session.user_id) throw new Error('A sessão mudou. Recarregue a base.');
      const next=mergeWorkspace(batch.sent,latest.current,workspaceFrom(snapshot));
      base.current=snapshot; pending.current=null; latest.current=next; apply(next,snapshot.member);
      const remaining=diffWorkspace(snapshot,next).length;
      setStatus(remaining ? 'pending' : 'saved'); setMessage('');
      if (!remaining) { const key=draftKey(); if (key) try {localStorage.removeItem(key);} catch { /* The server has confirmed the commit. */ } }
      else saveDraft();
      if(!remaining){try{
        const source=restoredSource.current;if(source&&localStorage.getItem(source.key)===source.raw)localStorage.removeItem(source.key);
        restoredSource.current=null;const drafts=readPendingDrafts(localStorage,snapshot.member.user_id);recovery.current=drafts.length?JSON.stringify({drafts}):null;setSavedDraftsCount(drafts.length);
      }catch{/* Successful server confirmation is not undone by browser cleanup. */}}
      setTick(t=>t+1);
    } catch (error) {
      if (version===epoch.current) {
        paused.current=true; transientFailure.current=retryable; setStatus('error');
        const preserved=saveDraft();
        const scheduled=retryable && scheduleRetry();
        setMessage((error instanceof RequestTimeoutError ? 'O servidor demorou para confirmar.' : 'Sem confirmação do servidor.')+(preserved ? ' Seu rascunho foi preservado.' : ' O navegador não conseguiu preservar uma cópia. Não feche a página; baixe os dados.')+(scheduled ? ' Tentando novamente automaticamente sem duplicar o cadastro.' : ' Use Tentar novamente para conferir a mesma operação.'));
      }
    } finally { busy.current=false; if(refreshRequested.current){refreshRequested.current=false;queueMicrotask(()=>{void load();});} }
  },[apply,saveDraft,load,automaticRetry]);
  useEffect(()=>{
    if (IS_DEMO || !HAS_CLOUD_CONFIG) return;
    void load();
    const client=createClient();
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_IN' && base.current && base.current.member.user_id!==session?.user.id) {
        automaticRetry.clear();transientFailure.current=false;saveDraft();epoch.current++;base.current=null;pending.current=null;paused.current=false;recovery.current=null;latest.current=emptyWorkspace();apply(latest.current,null);
      }
      if (event==='SIGNED_IN' || event==='TOKEN_REFRESHED') queueMicrotask(()=>{void load();});
      if (event==='SIGNED_OUT') { automaticRetry.clear(); transientFailure.current=false; saveDraft(); epoch.current++; base.current=null; pending.current=null; paused.current=false; recovery.current=null; latest.current=emptyWorkspace(); apply(latest.current,null); setStatus('signed-out'); }
    });
    const online=()=>{
      if(document.visibilityState==='hidden')return;
      if(transientFailure.current && pending.current && base.current){
        automaticRetry.clear();paused.current=false;void flush();
      } else if(!paused.current) void load();
    };
    window.addEventListener('online',online);
    window.addEventListener('focus',online);
    const poll=setInterval(()=>{if (document.visibilityState !== 'hidden' && navigator.onLine && base.current && !diffWorkspace(base.current,latest.current).length && !pending.current) void load();},30000);
    const beforeUnload=(event:BeforeUnloadEvent)=>{
      if (pending.current || recovery.current || base.current && diffWorkspace(base.current,latest.current).length) {event.preventDefault(); event.returnValue=''; saveDraft();}
    };
    const preserve=()=>{if(base.current && (pending.current || diffWorkspace(base.current,latest.current).length)) saveDraft();};
    const visibility=()=>{if(document.visibilityState==='hidden') preserve();else online();};
    window.addEventListener('pagehide',preserve);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('beforeunload',beforeUnload);
    return ()=>{subscription.unsubscribe();clearInterval(poll);window.removeEventListener('online',online);window.removeEventListener('focus',online);window.removeEventListener('beforeunload',beforeUnload);window.removeEventListener('pagehide',preserve);document.removeEventListener('visibilitychange',visibility);};
  },[apply,load,saveDraft,flush,automaticRetry]);
  useEffect(()=>{
    if (IS_DEMO || !base.current) return;
    const changes=diffWorkspace(base.current,data);
    if (!changes.length && !pending.current) return;
    saveDraft();
    if (paused.current) return;
    setStatus('pending');
    const timer=setTimeout(()=>{void flush();},350);
    return ()=>clearTimeout(timer);
  },[data,tick,flush,saveDraft]);
  const retry=()=>{automaticRetry.clear();paused.current=false; if (base.current && (pending.current || diffWorkspace(base.current,latest.current).length)) void flush(); else { if(!base.current) setStatus('loading'); void load(); }};
  const exportDraft=()=>{
    let value:unknown={data:latest.current,request:pending.current};
    if (recovery.current) try {value=JSON.parse(recovery.current);} catch {value={raw:recovery.current};}
    download(value,`navegando-rascunho-${Date.now()}.json`);
  };
  const reload=()=>{
    if (!window.confirm('Baixe o rascunho antes de continuar. Recarregar descarta as alterações locais que ainda não foram confirmadas. Continuar?')) return;
    try {
      if(base.current) archivePendingDrafts(localStorage,readPendingDrafts(localStorage,base.current.member.user_id));
    } catch { setMessage('Não foi possível arquivar os rascunhos. Baixe uma cópia e libere espaço antes de recarregar.'); return; }
    automaticRetry.clear(); transientFailure.current=false;
    epoch.current++; paused.current=false; recovery.current=null; pending.current=null;
    if (base.current) {latest.current=workspaceFrom(base.current); apply(latest.current,base.current.member);}
    void load();
  };
  return {status,message,savedDraftsCount,refresh:load,retry,exportDraft,reload};
}
