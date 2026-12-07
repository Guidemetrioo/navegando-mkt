import type { Employee, EventItem } from '@/types/database';
import type { BriefingCategoryMode } from '@/lib/briefing-document';

const VALIDATOR_IDS = new Set(['usr-gabriela', 'usr-larissa', 'usr-alexandre']);
const VALIDATOR_USERNAMES = new Set(['gabriela', 'larissa', 'alexandre', 'ale']);

/**
 * Permissão exclusiva de validação e solicitação de ajuste de briefings:
 * apenas Gabriela, Larissa e Alexandre (Alê) podem validar ou solicitar ajustes.
 */
export function isBriefingValidator(
  employee?: Pick<Employee, 'id' | 'username' | 'nome'> | null,
  loggedId?: string | null
): boolean {
  if (loggedId && VALIDATOR_IDS.has(loggedId)) return true;
  if (!employee) return false;
  if (employee.id && VALIDATOR_IDS.has(employee.id)) return true;
  const user = (employee.username || '').trim().toLowerCase();
  if (user && VALIDATOR_USERNAMES.has(user)) return true;
  const nome = (employee.nome || '').trim().toLowerCase();
  return nome.startsWith('gabriela') || nome.startsWith('larissa') || nome.startsWith('alexandre');
}

export function isEventBriefingApproved(
  ev: Partial<EventItem>,
  mode: BriefingCategoryMode
): boolean {
  if (mode === 'edicao') {
    if (ev.briefing_edicao_aprovado) return true;
    const vids = ev.briefing_edicao_videos || [];
    const filled = vids.filter((v) => v.roteiro?.trim() || v.titulo?.trim());
    return filled.length > 0 && filled.every((v) => Boolean(v.aprovado));
  }
  if (ev.briefing_aprovado) return true;
  const vids = ev.briefing_videos || [];
  const filled = vids.filter((v) => v.roteiro?.trim() || v.titulo?.trim());
  return filled.length > 0 && filled.every((v) => Boolean(v.aprovado));
}

export function getEventBriefingApprover(
  ev: Partial<EventItem>,
  mode: BriefingCategoryMode
): string | null {
  if (mode === 'edicao') {
    const first = ev.briefing_edicao_videos?.find((c) => c.aprovadoPor)?.aprovadoPor;
    return first || null;
  }
  return ev.briefing_aprovado_por || ev.briefing_videos?.find((c) => c.aprovadoPor)?.aprovadoPor || null;
}

export function getEventBriefingAdjustment(
  ev: Partial<EventItem>,
  mode: BriefingCategoryMode
): { requested: boolean; text: string; by: string | null; at: string | null } {
  if (mode === 'edicao') {
    return {
      requested: Boolean(ev.briefing_edicao_ajuste_solicitado && ev.briefing_edicao_ajuste_texto?.trim()),
      text: ev.briefing_edicao_ajuste_texto?.trim() || '',
      by: ev.briefing_edicao_ajuste_por || null,
      at: ev.briefing_edicao_ajuste_em || null,
    };
  }
  return {
    requested: Boolean(ev.briefing_ajuste_solicitado && ev.briefing_ajuste_texto?.trim()),
    text: ev.briefing_ajuste_texto?.trim() || '',
    by: ev.briefing_ajuste_por || null,
    at: ev.briefing_ajuste_em || null,
  };
}

export function getEventBriefingEditor(
  ev: Partial<EventItem>,
  mode: BriefingCategoryMode
): { by: string | null; at: string | null } {
  if (mode === 'edicao') {
    return {
      by: ev.briefing_edicao_editado_por?.trim() || null,
      at: ev.briefing_edicao_editado_em || null,
    };
  }
  return {
    by: ev.briefing_editado_por?.trim() || null,
    at: ev.briefing_editado_em || null,
  };
}
