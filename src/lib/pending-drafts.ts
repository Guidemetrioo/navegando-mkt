import { diffWorkspace } from './workspace';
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
