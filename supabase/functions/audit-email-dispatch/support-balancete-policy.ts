// Allowlist de relatórios coletivos de Suporte, sem abrir a permissão setorial global.
// Cada perfil é validado por UUID, e-mail, escopo e setor; não autoriza outros setores.
const SUPPORT_BALANCETE_RECIPIENTS = new Map<string, string>([
  ['40752b0b-c2a4-4031-9496-733b6f846d76', 'financeiro@arquem.com.br'],
  ['6fef9b8a-cd33-4ef3-8d78-30e07ba1b4e2', 'inteligencia.gerencia@arquem.com.br']
]);

const normalize = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function isAuthorizedSupportBalanceteRecipient(rec: Record<string, unknown>): boolean {
  const id = String(rec.id ?? '');
  const expectedEmail = SUPPORT_BALANCETE_RECIPIENTS.get(id);
  if (!expectedEmail || normalize(rec.email) !== expectedEmail) return false;
  if (normalize(rec.scope) !== 'sector') return false;

  const rawSectors = Array.isArray(rec.sectors) && rec.sectors.length
    ? rec.sectors
    : rec.sector ? [rec.sector] : [];
  const sectors = [...new Set(rawSectors.map(normalize).filter(Boolean))];
  if (sectors.length !== 1 || sectors[0] !== 'suporte') return false;

  const people = Array.isArray(rec.collaborator_names) && rec.collaborator_names.length
    ? rec.collaborator_names
    : rec.collaborator_name ? [rec.collaborator_name] : [];
  return people.length === 0;
}
