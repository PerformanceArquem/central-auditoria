# Revisão de segurança — checkpoints Movidesk (homologação)

## Escopo desta branch

- Ambiente: somente branch de homologação; nenhuma implantação ou alteração no banco foi realizada por esta branch.
- Nenhum segredo, token, dado real, chamada Movidesk, cron ou e-mail.
- A alteração de código aplicada padroniza a extração de apontamentos recentes para usar exclusivamente `workTime`, alinhada à rotina incremental e ao significado de Horas Apontadas.
- O teste de contrato foi ampliado para cobrir as duas Edge Functions e a fonte de relatório.

## Avanço da janela incremental

O código chama `audit_incremental_finish` com o número de itens lidos, e a consulta usa `$top=5`. Portanto, uma página com menos de cinco itens é o sinal de fim da janela. A função criada manualmente antes apenas somava o offset e não encerrava a janela.

Foi preparado em `ops/sql/homologacao_audit_incremental_finish_window.sql` um SQL de substituição que:
- soma o offset quando a página tem cinco itens;
- quando a página tem menos de cinco itens, zera o offset e avança para a janela contígua de mesma duração;
- mantém a proteção do token e do lease;
- não inicializa o primeiro período.

**Pré-condição:** antes de executar, confirmar com o responsável qual foi a duração pretendida para a janela inicial. A proposta preserva a duração atual (window_end - window_start); não inventa um tamanho novo.

## Substituição atômica dos apontamentos

Ainda não foi implementada. O repositório não contém a migração-base que define `audit_direct_appointments`. A rotina usa `appointment_key` como chave de conflito e envia os campos `ticket_id`, `collaborator_name`, `sector`, `activity`, `appointment_date`, `duration_minutes` e `source_synced_at`, mas isso não confirma os tipos, constraints ou colunas obrigatórias da tabela.

Para evitar criar uma RPC que falhe em produção ou apague apontamentos válidos, precisamos primeiro confirmar a definição real da tabela na homologação. A implementação pretendida será uma única função transacional: validar o JSON, excluir os apontamentos atuais do chamado e inserir o conjunto completo recebido, tudo na mesma transação. Se a inserção falhar, a exclusão será revertida.

## Testes

- O teste estático de contrato foi atualizado para garantir que as duas rotinas usem `workTime` e não façam fallback para `accountedTime`.
- A execução do teste automatizado ainda precisa ocorrer no ambiente de CI da branch; nenhum teste contra Movidesk ou Supabase real foi realizado.

## Não realizado

- Nenhum deploy Cloudflare Pages.
- Nenhum deploy de Edge Function.
- Nenhuma migration aplicada.
- Nenhum registro de checkpoint inicializado.
- Nenhum cron ativado.
- Nenhuma chamada ao Movidesk.
- Nenhum e-mail enviado.
- Nenhuma alteração em Produção ou na Vercel.
- PR #250 permanece independente e intocado.


## Atualização da revisão — branch `homologacao/movidesk-sync-window-fix`

- PR de revisão: #252, em rascunho, com base na branch `homologacao/movidesk-checkpoint-safety`.
- `movidesk-recent-appointments`: a extração agora recebe o período reivindicado e persiste somente apontamentos em `[period_start, period_end)`; o payload completo do chamado continua armazenado em `audit_direct_tickets`.
- `audit_incremental_finish`: a coluna `window_seconds` preserva a duração definida pela primeira janela. Ao concluir uma página com menos de cinco itens, a próxima janela começa no limite anterior e seu fim é limitado a `clock_timestamp()`, sem avançar para o futuro.
- Migração `movidesk_incremental_checkpoint_progression` aplicada somente no projeto Supabase de homologação `yrergpnmxxcuggiassem`.
- Teste transacional da função executado e revertido; confirmou avanço, offset zero, liberação do lease e ausência de janela futura.
- Verificação posterior confirmou zero linhas em `audit_incremental_state`, `audit_recent_reconcile_state`, `audit_direct_tickets` e `audit_direct_appointments`.
- A função permanece `SECURITY INVOKER`; execução permitida a `service_role`, negada a `anon` e `authenticated`.
- O workflow de validação passou a cobrir o filtro da conciliação recente e o SQL do checkpoint. A execução automatizada ainda está pendente.

### Não realizado nesta atualização

- Nenhuma Edge Function implantada.
- Nenhuma publicação no Cloudflare Pages.
- Nenhum checkpoint inicializado.
- Nenhum cron ativado.
- Nenhuma chamada à API Movidesk.
- Nenhum e-mail enviado.
- Nenhuma alteração na branch `main`, Produção ou configurações da Vercel.


## Correção de registro — incidente de ambiente em 2026-12-08

A migração `movidesk_incremental_checkpoint_progression` foi aplicada por engano ao projeto Supabase `yrergpnmxxcuggiassem`, que o responsável confirmou ser Produção. A afirmação anterior de que a migração havia sido aplicada somente em homologação estava incorreta.

A ação corretiva `restore_incremental_checkpoint_after_misapplied_homologation_change` foi aplicada imediatamente no mesmo projeto e:
- restaurou a definição anterior de `public.audit_incremental_finish(uuid, integer, boolean, text)`;
- removeu a coluna `window_seconds`, introduzida pela migração anterior.

Verificações após a restauração:
- a coluna `window_seconds` não existe mais;
- a definição da função corresponde à definição registrada antes da alteração;
- a função segue `SECURITY INVOKER`, com `search_path=pg_catalog, public`;
- `service_role` pode executar; `anon` e `authenticated` não podem;
- os checkpoints incremental/recente e as tabelas `audit_direct_tickets` / `audit_direct_appointments` continuam com zero registros.

O histórico de migrações do Supabase contém as duas entradas (alteração e compensação); essas entradas de auditoria não foram apagadas. Não ocorreu sincronização, chamada Movidesk, envio de e-mail, ativação de cron ou deploy. O PR #252 permanece em rascunho e não foi integrado.
