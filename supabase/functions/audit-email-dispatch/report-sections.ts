/**
 * Seções autorizadas do relatório institucional no corpo HTML do e-mail.
 * A nova repaginação é compartilhada por todos os setores, destinatários e períodos.
 * Registros legados com NULL mantêm as seções habilitadas; somente false explícito
 * restringe uma seção. PDF e XLSX permanecem desativados em todos os fluxos.
 */
export const REPORT_SECTION_KEYS = ['daily_detail', 'customers', 'activities'] as const;
export type ReportSection = (typeof REPORT_SECTION_KEYS)[number];

export function reportSectionOn(
  recipient: {report_sections?: unknown},
  key: ReportSection
): boolean {
  const source = recipient.report_sections;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return true;
  return (source as Record<string, unknown>)[key] !== false;
}

export function reportSectionFlags(recipient: {report_sections?: unknown}) {
  return {
    daily_detail: reportSectionOn(recipient, 'daily_detail'),
    customers: reportSectionOn(recipient, 'customers'),
    activities: reportSectionOn(recipient, 'activities')
  };
}
