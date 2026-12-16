// Regra central: somente isDeleted === true invalida uma ação.
// false, null ou ausência do campo preservam compatibilidade legada.
export function isScorableMovideskAction(action: unknown): boolean {
  if (!action || typeof action !== 'object') return true;
  return (action as Record<string, unknown>).isDeleted !== true;
}
