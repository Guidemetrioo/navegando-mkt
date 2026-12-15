import { diffWorkspace, workspaceFrom, validateChanges, scopeSnapshotForMember, isManager } from './workspace';
import type { CloudSnapshot, Workspace, Change } from './workspace';
export interface DraftStorage { length: number; key(index: number): string | null; getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void; }
export function readPendingDrafts(storage: DraftStorage, userId: string, except?: string): {key:string;raw:string}[] {
  const prefix = `navegando-pending:${userId}`;
  const drafts: {key:string;raw:string}[] = [];
  for (let i=0; i<storage.length; i++) {
    const key=storage.key(i);
    if (key && key!==except && (key===prefix || key.startsWith(`${prefix}:`))) {
      const raw=storage.getItem(key);
      if (raw) {
        // Older clients wrote empty v2 drafts even on a clean sign-out. Keep the
        // original bytes, but do not block attendance for an empty known format.
        let empty = false;
        try {
          const value = JSON.parse(raw);
          empty = value?.version === 2 && value.userId === userId && Array.isArray(value.changes) && value.changes.length === 0 && value.request === null;
        } catch { /* Unknown or damaged drafts still require recovery. */ }
        if (!empty) drafts.push({key,raw});
      }
    }
  }
  return drafts;
}
export function archivePendingDrafts(storage: DraftStorage, drafts: {key:string;raw:string}[]): void {
  // Never delete a draft unless its archival copy was written successfully.
  for (const draft of drafts) {
    storage.setItem(draft.key.replace('navegando-pending:', 'navegando-archived:'),draft.raw);
    storage.removeItem(draft.key);
  }
}

export function makePendingDraft(base:CloudSnapshot, latest:Workspace, batch:{requestId:string;changes:Change[]}|null) {
  const changes = diffWorkspace(base,latest);
  if (!changes.length && !batch) return null;
  return {version:2,userId:base.member.user_id,changes,request:batch ? {requestId:batch.requestId,changes:batch.changes} : null,exportedAt:new Date().toISOString()};
}

/** Restore one compatible draft without replacing newer server revisions or blocking unrelated work. */
export function resumableDraft(base:CloudSnapshot,drafts:{key:string;raw:string}[]){
 const known=new Map(base.records.map(r=>[r.kind+'/'+r.id,r]));
 for(const draft of drafts){try{
  const value=JSON.parse(draft.raw);
  if(value?.version!==2||value.userId!==base.member.user_id||!Array.isArray(value.changes))continue;
  const request=value.request;
  if(request && (typeof request.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(request.requestId)))continue;
  if(request && (!Array.isArray(request.changes)||!request.changes.length))continue;
  const batches=[value.changes,...(request?[request.changes]:[])];
  let compatible=true;
  for(const changes of batches){if(changes.length)validateChanges(changes);for(const c of changes as Change[]){
   if(c.kind==='pontos'||c.kind==='employees')compatible=false;
   if((known.get(c.kind+'/'+c.id)?.revision??0)!==c.expected)compatible=false;
   if(!isManager(base.member.role) && !(c.kind==='events'&&known.has('events/'+c.id)||c.kind==='despesas'&&c.data?.employee_id===base.member.employee_id))compatible=false;
  }}
  if(!compatible||(!value.changes.length&&!request))continue;
  const apply=(changes:Change[])=>{const rows=new Map(base.records.map(r=>[r.kind+'/'+r.id,r]));for(const c of changes){if(c.data)rows.set(c.kind+'/'+c.id,{kind:c.kind,id:c.id,revision:c.expected||1,data:c.data});else rows.delete(c.kind+'/'+c.id);}return workspaceFrom(scopeSnapshotForMember({member:base.member,records:[...rows.values()]}));};
  return {key:draft.key,workspace:apply(value.changes),request:request?{requestId:request.requestId,changes:request.changes as Change[],sent:apply(request.changes)}:null};
 }catch{/* Keep unknown/conflicting drafts byte-for-byte; they do not lock other modules. */}}
 return null;
}
