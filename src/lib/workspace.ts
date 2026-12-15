import { isEditingTeam } from './editing-control';
import { isValidReceipt } from './reimbursement-receipt';
import type { BancoHorasLancamento } from './clt-roster-engine';
import type { Employee, Client, EventItem, PontoRegistro, MediaDeliverable, ReelMetric, ClientMention, TeamRole, DespesaGravacao, TransacaoFinanceira, FuncionarioSalario } from '../types/database';

export interface Workspace {
  banco_horas: BancoHorasLancamento[];
  employees: Employee[];
  clients: Client[];
  events: EventItem[];
  pontos: PontoRegistro[];
  deliverables: MediaDeliverable[];
  reels: ReelMetric[];
  mentions: ClientMention[];
  despesas: DespesaGravacao[];
  transacoes: TransacaoFinanceira[];
  salarios: (FuncionarioSalario & {id:string})[];
}
export const ENTITY_KEYS = ['employees', 'clients', 'events', 'pontos', 'deliverables', 'reels', 'mentions', 'despesas', 'transacoes', 'salarios', 'banco_horas'] as const;
export type Entity = typeof ENTITY_KEYS[number];
export interface Member { employee_id: string; role: TeamRole; user_id: string; }
export interface CloudRecord { kind: Entity; id: string; data: Record<string, unknown>; revision: number; }
export interface CloudSnapshot { member: Member; records: CloudRecord[]; }
export interface Change { kind: Entity; id: string; expected: number; data: Record<string, unknown> | null; }
export const emptyWorkspace = (): Workspace => ({ banco_horas: [], employees: [], clients: [], events: [], pontos: [], deliverables: [], reels: [], mentions: [], despesas: [], transacoes: [], salarios: [] });
// Display eligibility only; each attendance mutation is authorized again by the database.
export const isAttendanceEditor = (id?: string | null) => id === 'usr-alexandre' || id === 'usr-larissa';
export const isFinanceMember = (id?: string | null) => id === 'usr-bruna-financeiro';
export const isManager = (role: TeamRole | undefined) => role === 'dono' || role === 'gerente';
export const isSelfOnlyRole = (role: TeamRole | undefined) =>
  role === 'filmmaker' || role === 'modelo' || role === 'criadora';

export const SCHEDULE_VIEWER_IDS = new Set(['usr-carol', 'usr-lucas', 'usr-guilherme-guimaraes', 'usr-matheus-malheiro']);

export const FULL_VIEWER_IDS = new Set(['usr-lucas']);
export const isReadOnlyViewer = (employeeId?: string | null) =>
  Boolean(employeeId && FULL_VIEWER_IDS.has(employeeId));

export function isEventAssignedToMember(
  data: Record<string, unknown> | undefined | null,
  employeeId: string
): boolean {
  if (!data || !employeeId) return false;
  const assigned = Array.isArray(data.assigned_employee_ids) ? data.assigned_employee_ids : [];
  if (assigned.includes(employeeId)) return true;
  if (data.modelo_editora_id === employeeId) return true;
  const edicaoVideos = Array.isArray(data.briefing_edicao_videos)
    ? (data.briefing_edicao_videos as Array<Record<string, unknown>>)
    : [];
  return edicaoVideos.some((v) => Boolean(v && v.modeloEditoraId === employeeId));
}

/**
 * Restringe o snapshot da base central quando o membro é filmmaker, modelo ou criadora:
 * - Todos os funcionários visualizam todos os compromissos da agenda;
 * - Modelos e criadoras não veem quem está escalado nos compromissos em que não participam,
 *   mas veem todos os integrantes das gravações em que estão escaladas;
 * - Pontos, banco de horas e despesas continuam restritos ao próprio membro.
 */
export function scopeSnapshotForMember(snapshot: CloudSnapshot): CloudSnapshot {
  if (isFinanceMember(snapshot.member.employee_id)) return { ...snapshot, records: snapshot.records.filter(r => ['employees','clients','pontos','despesas','transacoes','salarios'].includes(r.kind)) };
  if (!isSelfOnlyRole(snapshot.member.role)) return snapshot;
  const selfId = snapshot.member.employee_id;
  const isModelRole = snapshot.member.role === 'modelo' || snapshot.member.role === 'criadora';

  const records = snapshot.records.flatMap((record): CloudRecord[] => {
    if (record.kind === 'events') {
      if (!isModelRole) return [record];
      const sanitized = { ...record.data };
      delete sanitized.relatorio_filmmaker;
      if (!isEventAssignedToMember(record.data, selfId)) {
        sanitized.assigned_employee_ids = [];
        delete sanitized.modelo_editora_id;
      }
      return [{ ...record, data: sanitized }];
    }
    if (record.kind === 'pontos' || record.kind === 'banco_horas' || record.kind === 'despesas') {
      const ownerId = record.data.employee_id;
      if (typeof ownerId === 'string' && ownerId !== selfId) return [];
    }
    return [record];
  });

  return {
    member: snapshot.member,
    records,
  };
}
const modules: Record<TeamRole, readonly string[]> = {
  dono: ['home','dashboard','mes','semana','escala','minha-agenda','ponto','banco-horas','relatorios','briefing','reembolsos','feedback','arquivos','clientes','metricas-reels','mural-ugc','backups','financeiro','whatsapp'],
  gerente: ['home','dashboard','mes','semana','escala','minha-agenda','ponto','banco-horas','relatorios','briefing','reembolsos','feedback','arquivos','clientes','metricas-reels','mural-ugc','backups','financeiro','whatsapp'],
  filmmaker: ['home','mes','semana','escala','minha-agenda','ponto','relatorios','briefing','reembolsos','feedback','arquivos','metricas-reels'],
  modelo: ['home','mes','semana','minha-agenda','ponto','briefing','reembolsos','feedback'],
  criadora: ['home','mes','semana','minha-agenda','ponto','briefing','reembolsos','feedback'],
  interno: ['home','mes','semana','minha-agenda','ponto','banco-horas','briefing','reembolsos','feedback','arquivos'],
};
export function mayAccess(role: TeamRole | undefined, view: string, employeeId?: string | null): boolean {
  if (view === 'controle-edicao') return Boolean(role && isEditingTeam(employeeId));
  if (isFinanceMember(employeeId)) return ['ponto','financeiro','reembolsos'].includes(view);
  if (isReadOnlyViewer(employeeId)) return modules.gerente.includes(view);
  if (role === 'interno' && view === 'escala' && employeeId && SCHEDULE_VIEWER_IDS.has(employeeId)) return true;
  return role !== undefined && (modules[role]?.includes(view) ?? false);
}

/** Relationship objects are reconstructed for display and never stored recursively. */
export function canonical(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Registro inválido.');
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    if (['client','employee','employees','event','filmmaker','criadora','thumbnail_url'].includes(key)) continue;
    const entry = (value as Record<string, unknown>)[key];
    if (entry !== undefined) result[key] = stable(entry);
  }
  if (typeof result.photo_storage_path === 'string') result.foto_url = `private:ponto-evidencias/${result.photo_storage_path}`;
  return result;
}
function stable(value:unknown):unknown {
  if(Array.isArray(value)) return value.map(stable);
  if(value && typeof value==='object') return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)]));
  return value;
}
export const same = (a: unknown, b: unknown) => JSON.stringify(a && typeof a === 'object' ? canonical(a) : a) === JSON.stringify(b && typeof b === 'object' ? canonical(b) : b);
export function workspaceFrom(snapshot: CloudSnapshot): Workspace {
  const data = emptyWorkspace();
  for (const record of snapshot.records) {
    if (ENTITY_KEYS.includes(record.kind)) (data[record.kind] as unknown[]).push(structuredClone(record.data));
  }
  return data;
}
/** Detect all server changes, including membership which must never become a browser write. */
export function cloudSnapshotChanged(before: CloudSnapshot | null, after: CloudSnapshot): boolean {
  if (!before || !same(before.member, after.member)) return true;
  const normalized = (snapshot: CloudSnapshot) => snapshot.records
    .map(row => ({ kind: row.kind, id: row.id, revision: row.revision, data: canonical(row.data) }))
    .sort((a, b) => `${a.kind}:${a.id}`.localeCompare(`${b.kind}:${b.id}`));
  return JSON.stringify(normalized(before)) !== JSON.stringify(normalized(after));
}

/** Signed URLs are presentation state; refreshing them must not become a database write. */
export function cloudEvidenceChanged(before: CloudSnapshot | null, after: CloudSnapshot): boolean {
  if (!before) return true;
  const links = (snapshot: CloudSnapshot) => snapshot.records
    .filter(row => row.kind === 'pontos' && typeof row.data.photo_storage_path === 'string')
    .map(row => [row.id, row.data.photo_storage_path, row.data.foto_url]).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify(links(before)) !== JSON.stringify(links(after));
}

export function diffWorkspace(base: CloudSnapshot, local: Workspace): Change[] {
  const changes: Change[] = [];
  for (const kind of ENTITY_KEYS) {
    if (kind === 'employees') continue; // Membership is provisioned by an administrator outside the browser.
    const before = new Map(base.records.filter(r => r.kind === kind).map(r => [r.id, r]));
    for (const row of local[kind]) {
      const old = before.get(row.id);
      const data = canonical(row);
      if (!old || !same(old.data, data)) changes.push({kind, id: row.id, expected: old?.revision ?? 0, data});
      before.delete(row.id);
    }
    for (const old of before.values()) changes.push({kind, id: old.id, expected: old.revision, data: null});
  }
  return changes;
}
/** A response cannot overwrite edits made while that request was in flight. */
export function mergeWorkspace(sent: Workspace, latest: Workspace, remote: Workspace): Workspace {
  const merged = emptyWorkspace();
  for (const kind of ENTITY_KEYS) {
    const before = new Map(sent[kind].map(row => [row.id, row]));
    const now = new Map(latest[kind].map(row => [row.id, row]));
    const cloud = new Map(remote[kind].map(row => [row.id, row]));
    for (const id of new Set([...before.keys(), ...now.keys(), ...cloud.keys()])) {
      const local = now.get(id);
      const picked = same(before.get(id), local) ? cloud.get(id) : local;
      if (picked) (merged[kind] as unknown[]).push(picked);
    }
  }
  return merged;
}

export function validateChanges(value: unknown): asserts value is Change[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new Error('Envie de 1 a 100 alterações por operação.');
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object') throw new Error('Alteração inválida.');
    const row = item as Change;
    if (!ENTITY_KEYS.includes(row.kind) || row.kind === 'employees' || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(row.id)) throw new Error('Identificador inválido.');
    if (!Number.isSafeInteger(row.expected) || row.expected < 0) throw new Error('Versão inválida.');
    const key = `${row.kind}/${row.id}`;
    if (ids.has(key)) throw new Error('Registro repetido na mesma operação.');
    ids.add(key);
    if (row.data === null) continue;
    if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data) || row.data.id !== row.id) throw new Error('Dados do registro inválidos.');
    if (JSON.stringify(row.data).length > 1_500_000) throw new Error('Registro excede o tamanho permitido.');
    for (const [field, entry] of Object.entries(row.data)) {
      if (typeof entry === 'string' && (field.endsWith('_url') || field.endsWith('_link') || field === 'link_postado') && entry && !(field === 'foto_url' && /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(entry))) {
        try { if (new URL(entry).protocol !== 'https:') throw new Error(); } catch { throw new Error(`Use um endereço HTTPS válido em ${field}.`); }
      }
    }
    if (row.kind === 'clients' && (typeof row.data.nome !== 'string' || !row.data.nome.trim())) throw new Error('Informe o nome do restaurante.');
    if (row.kind === 'events') {
      const d = row.data;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.data)) || !/^\d{2}:\d{2}(:\d{2})?$/.test(String(d.hora_inicio)) || !/^\d{2}:\d{2}(:\d{2})?$/.test(String(d.hora_fim)) || String(d.hora_fim) <= String(d.hora_inicio)) throw new Error('Data ou intervalo da gravação inválido.');
      if (!['gravacao','foto','edicao','reuniao'].includes(String(d.tipo)) || !['agendado','confirmado','realizado','cancelado'].includes(String(d.status)) || !Array.isArray(d.assigned_employee_ids)) throw new Error('Dados da gravação inválidos.');
    }
    if(row.kind === 'banco_horas') {
      const d=row.data;
      if(typeof d.employee_id!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.data)) || !Number.isSafeInteger(d.minutos) || typeof d.motivo!=='string' || !d.motivo.trim() || !['compensacao_folga','abono_horas','acrescimo_horas','desconto_horas','pagamento_he'].includes(String(d.tipo))) throw new Error('Confira funcionário, data, minutos e motivo do ajuste de horas.');
    }
    if (row.kind === 'despesas') {
      const d = row.data;
      if (typeof d.valor !== 'number' || !Number.isFinite(d.valor) || d.valor <= 0 || !String(d.descricao || '').trim() || !['pendente','aprovado','reembolsado','recusado'].includes(String(d.status))) throw new Error('Reembolso inválido.');
      if (!isValidReceipt(d.comprovante_arquivo, row.id, row.expected) && !(row.expected===0 && d.comprovante_storage_path && typeof d.comprovante_sha256==='string' && /^[a-f0-9]{64}$/.test(d.comprovante_sha256) && typeof d.comprovante_arquivo==='string' && d.comprovante_arquivo.startsWith('private:reembolso-evidencias/'+row.id+'/'))) throw new Error('Anexe um comprovante válido (imagem ou PDF).');
    }
    if (row.kind === 'pontos') {
      const d = row.data;
      if (!['entrada','almoco','retorno_almoco','saida'].includes(String(d.tipo)) || typeof d.latitude !== 'number' || !Number.isFinite(d.latitude) || Math.abs(d.latitude) > 90 || typeof d.longitude !== 'number' || !Number.isFinite(d.longitude) || Math.abs(d.longitude) > 180 || typeof d.precisao_metros !== 'number' || d.precisao_metros <= 0 || typeof d.foto_url !== 'string' || !d.foto_url.startsWith('data:image/')) throw new Error('Ponto exige foto e coordenadas reais com precisão válida.');
    }
    if (row.kind === 'deliverables' && (!['captado_raw','em_edicao','aguardando_aprovacao','ajustes_solicitados','aprovado','publicado'].includes(String(row.data.status)) || !String(row.data.titulo || '').trim())) throw new Error('Entregável inválido.');
  }
}

/** Reject partial/malformed responses before they can become a destructive baseline. */
export function validateCloudSnapshot(value: unknown): asserts value is CloudSnapshot {
  const s = value as CloudSnapshot | null;
  if (!s || !s.member || typeof s.member.user_id !== 'string' || !s.member.user_id || typeof s.member.employee_id !== 'string' || !s.member.employee_id || !Object.hasOwn(modules,s.member.role) || !Array.isArray(s.records)) throw new Error('Resposta incompleta da base central. Alterações locais preservadas.');
  const seen = new Set<string>();
  for (const record of s.records) {
    const key = `${record.kind}/${record.id}`;
    if (!ENTITY_KEYS.includes(record.kind) || typeof record.id !== 'string' || !record.id || !Number.isSafeInteger(record.revision) || record.revision < 1 || !record.data || typeof record.data !== 'object' || Array.isArray(record.data) || record.data.id !== record.id || seen.has(key)) throw new Error('Registros inválidos na resposta da base central.');
    seen.add(key);
  }
  if (!s.records.some(record => record.kind === 'employees' && record.id === s.member.employee_id)) throw new Error('Equipe incompleta na resposta da base central.');
}
