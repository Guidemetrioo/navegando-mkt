import type { Member } from './workspace';

export const FEEDBACK_REVIEWER_ID = 'usr-guilherme';
export const MAX_FEEDBACK_IMAGE_BYTES = 1_048_576;
export const FEEDBACK_PAGE_SIZE = 20;

export const canReadFeedback = (member: Pick<Member, 'employee_id'> | null | undefined) =>
  member?.employee_id === FEEDBACK_REVIEWER_ID;

export interface FeedbackInput {
  id: string;
  clientId: string;
  description: string;
  screenshot: { name: string; dataUrl: string };
}
export interface FeedbackRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  client_id: string;
  client_name: string;
  description: string;
  screenshot_name: string;
  created_at: string;
}

export function validateFeedbackInput(value: unknown): FeedbackInput {
  if (!value || typeof value !== 'object') throw new Error('Preencha os três campos do feedback.');
  const input = value as FeedbackInput;
  if (typeof input.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.id))
    throw new Error('Identificador do envio inválido.');
  if (typeof input.clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(input.clientId))
    throw new Error('Selecione o restaurante.');
  if (typeof input.description !== 'string' || !input.description.trim() || input.description.length > 10000)
    throw new Error('Descreva o problema em até 10.000 caracteres.');
  if (!input.screenshot || typeof input.screenshot.name !== 'string' || !input.screenshot.name.trim() || input.screenshot.name.length > 200)
    throw new Error('Selecione um print do problema.');
  if (typeof input.screenshot.dataUrl !== 'string' || input.screenshot.dataUrl.length > 1_400_000 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(input.screenshot.dataUrl))
    throw new Error('Envie um print PNG, JPG ou WebP de até 1 MB.');
  return {
    id: input.id, clientId: input.clientId, description: input.description.trim(),
    screenshot: { name: input.screenshot.name.trim(), dataUrl: input.screenshot.dataUrl },
  };
}
