import { assertEquals } from 'https://deno.land/std/assert/mod.ts';
import { isScorableMovideskAction } from './movidesk-action-validity.ts';

Deno.test('exclui ação explicitamente excluída', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: true }), false);
});
Deno.test('mantém ação explicitamente válida', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: false }), true);
});
Deno.test('mantém compatibilidade quando o campo está ausente ou nulo', () => {
  assertEquals(isScorableMovideskAction({}), true);
  assertEquals(isScorableMovideskAction({ isDeleted: null }), true);
});
Deno.test('não confunde cancelamento/conclusão com exclusão', () => {
  assertEquals(isScorableMovideskAction({ isDeleted: false, status: 'Cancelado' }), true);
  assertEquals(isScorableMovideskAction({ isDeleted: false, status: 'Concluído' }), true);
});
