import type { SyncStatus } from '@/hooks/useCentralWorkspace';

export function pontoSyncAllowsSubmission(status: SyncStatus, demo = false) {
  // Pending writes already have a validated base and are serialized by the sync queue.
  return demo || status === 'saved' || status === 'pending';
}

export function pontoSubmissionBlock({ hasPhoto, dayCompleted, status, demo = false }: {
  hasPhoto: boolean; dayCompleted: boolean; status: SyncStatus; demo?: boolean;
}): string | null {
  if (dayCompleted) return status === 'saved' || demo
    ? 'Os quatro tipos de ponto de hoje já foram registrados.'
    : 'Há uma tentativa neste navegador que ainda precisa de confirmação. Sincronize a tentativa existente antes de repetir.';
  if (!pontoSyncAllowsSubmission(status, demo)) {
    if (status === 'recovery') return 'Há um rascunho anterior para recuperar. Use o aviso da página para baixar e conferir esses dados antes de continuar.';
    if (status === 'signed-out') return 'Sua sessão expirou. Entre novamente para confirmar o ponto.';
    if (status === 'loading') return 'Carregando seus registros. Aguarde a conexão com a base central.';
    if (status === 'setup') return 'A base central não está configurada neste ambiente.';
    return 'A sincronização precisa de atenção. Sua foto foi preservada; tente sincronizar novamente.';
  }
  return hasPhoto ? null : 'Tire a foto para habilitar a confirmação do ponto.';
}

/** Attendance verifies its own identity at the dedicated endpoint, not the workspace sync. */
export function independentAttendanceStatus(status:SyncStatus):SyncStatus{
 return status==='signed-out'||status==='setup'?status:'saved';
}
