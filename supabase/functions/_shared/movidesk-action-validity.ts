// Regra central: somente isDeleted === true invalida uma ação.
// false, null ou ausência do campo preservam compatibilidade legada.
export function isScorableMovideskAction(action: unknown): boolean {
  if (!action || typeof action !== 'object') return true;
  return (action as Record<string, unknown>).isDeleted !== true;
}

// Só invalida o chamado quando a origem fornece sinal explícito.
export function isScorableMovideskTicket(ticket: unknown): boolean {
  if (!ticket || typeof ticket !== 'object') return true;
  return (ticket as Record<string, unknown>).isDeleted !== true;
}
