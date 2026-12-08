// Exclui apenas relatórios particulares de apontamentos de Keila e Carla.
// Cadastros de equipe/gestão permanecem elegíveis, mesmo quando citam esses nomes.
const normalizePerson = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').trim().toLowerCase();

export function isExcludedPersonalAppointmentRecipient(rec: Record<string, unknown>): boolean {
  if (normalizePerson(rec.scope) === 'management') return false;
  const configured = Array.isArray(rec.collaborator_names) && rec.collaborator_names.length
    ? rec.collaborator_names
    : rec.collaborator_name ? [rec.collaborator_name] : [];
  // Sem exatamente um colaborador, o cadastro representa equipe/setor, não relatório pessoal.
  if (configured.length !== 1) return false;
  const firstName = normalizePerson(configured[0]).split(/\\s+/)[0] ?? '';
  return firstName === 'keila' || firstName === 'carla';
}
