// Seleção determinística dos apontamentos por escopo do destinatário.
// Mantém a compatibilidade do alias legado "Sucesso" -> "Sucesso do Cliente".
type Row = Record<string, unknown>;

const normalize = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function recipientScopeMatches(rec: Row, sector: unknown, person: unknown): boolean {
  const scope = String(rec.scope || 'sector');
  if (scope !== 'management' && scope !== 'sector') return false;

  const people = new Set(
    (Array.isArray(rec.collaborator_names) && rec.collaborator_names.length
      ? rec.collaborator_names
      : rec.collaborator_name ? [rec.collaborator_name] : [])
      .map(normalize).filter(Boolean)
  );
  const sectors = [...new Set(
    (Array.isArray(rec.sectors) && rec.sectors.length ? rec.sectors : [rec.sector])
      .map(normalize).filter(Boolean)
  )];

  const sourceSector = normalize(sector);
  const sectorMatches = scope === 'management' && sectors.length === 0
    ? true
    : sectors.some(allowed =>
        sourceSector === allowed ||
        (allowed === 'sucesso' && sourceSector === 'sucesso do cliente')
      );
  const personMatches = people.size === 0 || people.has(normalize(person));
  return sectorMatches && personMatches;
}

export function selectRecipientAppointments(rec: Row, appointments: Row[]): Row[] {
  return appointments.filter(appointment =>
    recipientScopeMatches(rec, appointment.sector, appointment.collaborator_name)
  );
}
