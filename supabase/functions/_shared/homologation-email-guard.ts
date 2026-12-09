/**
 * Hard stop for real email delivery in the Cloudflare/Supabase homologation branch.
 * Keep true until an explicit, separately reviewed release is approved.
 */
export const HOMOLOGATION_EMAIL_SAFE_MODE = true;

const BLOCKED_ACTIONS = new Set([
  'failed_report_send',
  'ticket_charge_notes_dispatch',
  'ticket_charge_validate',
  'ticket_charge_send',
  'test',
  'dispatch',
  'dispatch_noon_partial',
  'dispatch_weekly_preliminary',
  'prepare',
  'send',
  'scheduled',
  'triage_send',
]);

export function isHomologationActionBlocked(
  action: string,
  payload: Record<string, unknown> = {},
): boolean {
  if (!HOMOLOGATION_EMAIL_SAFE_MODE) return false;
  if (action === 'manual_official') return payload.previewOnly !== true;
  if (action === 'email_delivery_control') return payload.paused === false;
  return BLOCKED_ACTIONS.has(action);
}

export function assertEmailSendAllowedInHomologation(action: string, previewOnly = false): void {
  if (HOMOLOGATION_EMAIL_SAFE_MODE && !previewOnly) {
    throw new Error(`Envio real bloqueado nesta homologação (${action}). Nenhum e-mail foi enviado.`);
  }
}
