# Alert Center email — schema preflight

## Objetivo
Preparar a homologação da função `alert-center-email-dispatch` sem alterar o banco de produção, destinatários, agenda, secrets ou envio de mensagens.

## Evidências observadas no projeto Supabase `yrergpnmxxcuggiassem`
- A função ativa consultada foi `alert-center-email-dispatch`, versão 2. Não considerar como confirmada a versão 12 citada em mensagem anterior.
- O esquema público consultado contém `audit_direct_tickets`, `audit_direct_appointments`, `audit_recent_reconcile_state` e `audit_users`.
- `audit_recent_reconcile_state` usa a coluna `is_completed`; o código ativo consulta `completed`. Essa divergência precisa ser corrigida no código ou resolvida por contrato explícito antes do deploy.
- O inventário de tabelas consultado não apresentou `audit_alert_email_settings`, `audit_email_recipients`, `audit_email_holidays`, `audit_triage_lookup_review`, `audit_alert_email_history`, `audit_homologation_ticket_ids` ou `audit_email_delivery_control`.
- O repositório já contém SQL de instalação em `ops/alert-center-email-six-sectors.sql`, mas ele depende de `audit_email_recipients` e de IDs fixos de destinatários. Não aplicar esse script até reconciliar a origem e validar os seis cadastros.
- A migração `20261127133000_triage_lookup_review.sql` é explicitamente marcada como preparada para revisão e não deve ser aplicada automaticamente.

## Arquivo de validação
`ops/validate-alert-center-email-prerequisites.sql` é somente leitura. Ele lista relações, colunas e a função RPC necessários, marcando cada item como OK ou MISSING. Não cria objetos, não altera dados e não envia e-mails.

## Plano de correção — ainda não aplicado
1. Confirmar o projeto e o inventário completo do esquema com `list_tables(verbose=true)`.
2. Recuperar a fonte canônica dos destinatários e a migração que deveria criar `audit_email_recipients`; não inventar destinatários nem IDs.
3. Corrigir o contrato `is_completed` versus `completed` e adicionar teste automatizado de integração para a leitura do checkpoint.
4. Revisar dependências da RPC de snapshot, feriados, revisão de chamados e histórico, incluindo exclusão de chamados deletados e de homologação.
5. Implementar leitura direta Movidesk paginada e limitada, com tratamento de falhas por lote; não marcar como sincronizado um chamado que não foi confirmado na API.
6. Validar prévia em ambiente isolado com destinatários fictícios e provedor simulado. A prévia deve incluir setores inativos como desabilitados sem abortar a consulta; dispatch deve continuar recusando setores inativos.
7. Somente após revisão e aprovação separadas, planejar migração/deploy. Nenhum envio real deve ser feito durante homologação.

## Restrições
- Não executar `dispatch`, não chamar o provedor Gmail/Apps Script e não enviar mensagens.
- Não ativar Inteligência nem modificar qualquer destinatário.
- Não alterar cron, secrets, RLS, tabelas ou dados de produção nesta etapa.
- Manter JWT obrigatório.
