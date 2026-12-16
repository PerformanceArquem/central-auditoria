import { isScorableMovideskAction } from './movidesk-action-validity.ts';

function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(message + ': esperado ' + String(expected) + ', recebido ' + String(actual));
}

Deno.test('exclui ação explicitamente excluída', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: true }), false, 'isDeleted true');
});
Deno.test('mantém ação explicitamente válida', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: false }), true, 'isDeleted false');
});
Deno.test('mantém compatibilidade quando o campo está ausente ou nulo', () => {
  assertEquals(isScorableMovideskAction({}), true, 'campo ausente');
  assertEquals(isScorableMovideskAction({ isDeleted: null }), true, 'campo nulo');
});
Deno.test('não confunde cancelamento/conclusão com exclusão', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: false, status: 'Cancelado' }), true, 'cancelado');
  assertEquals(isScorableMovideskAction({ isDeleted: false, status: 'Concluído' }), true, 'concluído');
});
