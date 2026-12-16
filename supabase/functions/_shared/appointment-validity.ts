export const APPOINTMENT_SYNC_VERSION = 1;
export const INCLUDE_DELETED_ITEMS = "true";

type Row = Record<string, unknown>;

export function isDeletedAction(action: Row | null | undefined): boolean {
  return action?.isDeleted === true;
}

export function validTicketActions(ticket: Row): Row[] {
  const actions = Array.isArray(ticket.actions) ? ticket.actions as Row[] : [];
  return actions.filter(action => !isDeletedAction(action));
}

export function deletedActionIds(ticket: Row): string[] {
  const actions = Array.isArray(ticket.actions) ? ticket.actions as Row[] : [];
  return [...new Set(actions
    .filter(isDeletedAction)
    .map(action => String(action.id ?? "").trim())
    .filter(Boolean))];
}

export function isValidAppointment(row: Row | null | undefined): boolean {
  // Null/undefined keeps legacy records valid; only explicit invalidation blocks metrics.
  return Boolean(row) && row?.is_valid !== false;
}

export function markAppointmentSyncVersion<T extends Row>(ticket: T): T {
  return { ...ticket, _arquem_appointment_sync_version: APPOINTMENT_SYNC_VERSION };
}

export function hasCurrentAppointmentSyncVersion(ticket: Row | null | undefined): boolean {
  return ticket?._arquem_appointment_sync_version === APPOINTMENT_SYNC_VERSION;
}
