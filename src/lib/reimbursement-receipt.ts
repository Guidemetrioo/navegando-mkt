import type { CloudSnapshot } from './workspace';
const marker = /^private:reembolso-evidencias\/([a-zA-Z0-9_-]{1,100})\/(image\/(?:jpeg|png|webp)|application\/pdf)$/;
const inline = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/;
export function receiptReference(value: unknown) {
  const match = typeof value === 'string' ? marker.exec(value) : null;
  return match ? { id: match[1], mime: match[2] } : null;
}
export function isValidReceipt(value: unknown, id: string, expected: number) {
  if (value == null || value === '') return true;
  if (typeof value !== 'string') return false;
  return inline.test(value) || expected > 0 && receiptReference(value)?.id === id;
}
export function compactWorkspaceReceipts(snapshot: CloudSnapshot): CloudSnapshot {
  return { ...snapshot, records: snapshot.records.map(row => {
    if (row.kind !== 'despesas' || typeof row.data.comprovante_arquivo !== 'string') return row;
    const mime = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,/.exec(row.data.comprovante_arquivo)?.[1];
    return mime ? { ...row, data: { ...row.data, comprovante_arquivo: `private:reembolso-evidencias/${row.id}/${mime}` } } : row;
  }) };
}
export function receiptSource(receipt: { comprovante_arquivo?: string; comprovante_url?: string }) {
  const ref = receiptReference(receipt.comprovante_arquivo);
  return ref ? `/api/reembolsos/${encodeURIComponent(ref.id)}/receipt` : receipt.comprovante_arquivo || receipt.comprovante_url;
}
export function receiptIsImage(receipt: { comprovante_arquivo?: string; comprovante_url?: string }) {
  const ref = receiptReference(receipt.comprovante_arquivo);
  return ref ? ref.mime.startsWith('image/') : Boolean(receiptSource(receipt)?.startsWith('data:image/'));
}
