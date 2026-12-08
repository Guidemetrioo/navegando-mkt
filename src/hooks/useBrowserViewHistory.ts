'use client';
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { connectViewHistory, type WorkspaceView } from '@/lib/browser-view-history';

export function useBrowserViewHistory(enabled: boolean, owner: string, views: WorkspaceView[], setViews: Dispatch<SetStateAction<WorkspaceView[]>>, allowed: (view: WorkspaceView) => boolean) {
  const bridge = useRef<ReturnType<typeof connectViewHistory> | null>(null);
  const permission = useRef(allowed);
  const skipInitialSync = useRef(false);
  useEffect(() => { permission.current = allowed; }, [allowed]);
  useEffect(() => {
    if (!enabled) return;
    const connection = connectViewHistory(window, owner, view => permission.current(view), setViews);
    bridge.current = connection;
    skipInitialSync.current = true;
    return () => { connection.dispose(); bridge.current = null; };
  }, [enabled, owner, setViews]);
  useEffect(() => {
    if (!enabled) return;
    if (skipInitialSync.current) { skipInitialSync.current = false; return; }
    bridge.current?.sync(views);
  }, [enabled, views]);
  return () => bridge.current?.back();
}
