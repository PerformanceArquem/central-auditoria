# Proposta de estrutura-base — Supabase de homologação

**Status:** proposta técnica, não executável.  
**Projeto-alvo confirmado:** `yrergpnmxxcuggiassem` (homologação).  
**Projeto de produção:** `dvaaicqajlppuigeyejr` — fora do escopo.  
**Regra:** nenhum SQL foi executado; nenhuma tabela, função, bucket, usuário ou secret foi criado.

## 1. Objetivo e limites

Preparar uma base isolada para testar a Central de Auditoria, Ticket Manager e Monitoria com dados inteiramente sintéticos. Esta proposta não autoriza aplicar DDL, importar dados, sincronizar Movidesk/Zenvia, configurar cron, enviar e-mails ou publicar rotas operacionais.

O projeto de homologação deve usar credenciais próprias e nunca receber a URL, chaves ou service-role key de produção.

## 2. Evidência disponível

- O projeto Supabase de homologação está acessível, saudável e sem tabelas de aplicação encontradas no schema `public`; a listagem de migrations e Edge Functions retornou vazia.
- A pasta versionada `supabase/migrations` contém nove migrations de recursos incrementais, mas não contém a instalação inicial das tabelas-base.
- A busca no histórico e na árvore do repositório não localizou DDL original para `tm_tickets`, `tm_state`, `audit_users`, `audit_direct_tickets`, `audit_direct_appointments`, `audit_support_chat_times` ou `audit_email_recipients`.
- O código permite inferir parte do contrato de leitura/gravação, mas não revela tipos exatos, constraints, índices, triggers, políticas RLS, grants ou dados de referência.

## 3. Contrato mínimo conhecido — não é DDL confirmado

### Ticket Manager

| Tabela | Campos observados | Requisito inferido pelo código |
|---|---|---|
| `tm_tickets` | `id`, `data`, `updated_at` | `id` único; `data` JSON/JSONB; `updated_at` temporal |
| `tm_state` | `id`, `state`, `updated_at` | `id` único (identificador `shared`); `state` JSON/JSONB; `updated_at` temporal |

O handler principal faz upsert por `id`, grava até cinco tickets por lote e limita payloads. O código não comprova os tipos SQL, defaults ou política de acesso originais.

### Monitoria — tabelas pré-existentes consumidas pelos handlers

| Tabela | Campos observados | Finalidade |
|---|---|---|
| `audit_users` | `user_id`, `role`, `is_active` | ACL associada ao usuário autenticado |
| `audit_direct_tickets` | `ticket_id`, `payload` | Extrato sincronizado de tickets e ações |
| `audit_direct_appointments` | `collaborator_name`, `ticket_id`, `appointment_date`, `sector` | Apontamentos/agendamentos e elegibilidade |
| `audit_support_chat_times` | `ticket_id`, `owner_name` | Validação de responsável pelo chat |
| `audit_email_recipients` | `email`, `name`, `collaborator_name` | Resolução de nomes; sem disparo de e-mail |
| `audit_monitoria_extension_links` | `extension_id`, `collaborator_name`, `active`, `confirmed_at`, `updated_at` | Vínculo manual de ramais; existe apenas migration proposta separada |

**Atenção:** a lista acima é um mapa de campos usados no código, não especificação suficiente para criar tabelas compatíveis. Não inventar chaves primárias, tipos, relacionamentos ou regras de retenção.

## 4. Objetos incrementais já versionados

As nove migrations localizadas e suas dependências precisam ser tratadas separadamente:

1. `20261110124920_report_delivery_calendar.sql`: altera destinatários, tipos de relatório e agenda cron. **Excluir do primeiro ciclo de homologação**; contém alterações de agenda e cadastro de destinatários.
2. `20261110154000_automatic_forecast_variance_audit.sql`: cria snapshot e função que apaga e recalcula snapshots, além de agendar cron. **Não aplicar sem redesenhar para fixtures e sem cron.**
3. `20261110171000_ticket_charge_history.sql`: histórico de cobranças; não necessário para o primeiro teste da base.
4. `20261117170000_monitoria_reviews_and_internal_alerts.sql`: cria rotas de gestores, avaliações e alertas; depende de `audit_users`.
5. `20261123143000_ticket_inspection_staging.sql`: snapshots de inspeção e RPC; requer revisão de autorização da função e testes sintéticos.
6. `20261127133000_triage_lookup_review.sql`: cria fila de revisão e inclui IDs de tickets reais como seed. **Não copiar o seed para homologação.**
7. `20261202201921_monitoria_exclusion_audit_archive.sql`: depende das tabelas de avaliações, alertas e usuários.
8. `20261203133530_monitoria_chat_candidates_full_period.sql`: RPC depende de appointments, tickets, reviews e tempos de chat; candidatos não comprovam transcrição integral.
9. `20261203183243_monitoria_approved_review_revisions.sql`: depende de reviews e ACL; requer teste isolado e revisão da trilha de auditoria.

A migration proposta `lib/monitoria-extension-links.sql` também depende de `auth.users`; não aplicar antes de revisar o fluxo de confirmação manual dos ramais.

## 5. Ordem segura proposta

1. Obter o DDL original schema-only das tabelas-base, sem consultar linhas de produção, ou obter o pacote de instalação aprovado pelo mantenedor.
2. Comparar o DDL com os campos e operações realmente usados pelos handlers.
3. Elaborar migration inicial mínima e versionada, exclusivamente para o projeto de homologação.
4. Revisar PK/UK, FKs, tipos, nulabilidade, índices, RLS, grants, funções SECURITY DEFINER, search_path e privilégios.
5. Criar fixtures sintéticas identificadas como fictícias, sem nomes, e-mails, IDs de chamados ou gravações reais.
6. Aplicar primeiro a migration inicial no projeto de homologação, após aprovação específica.
7. Aplicar migrations incrementais selecionadas, uma por vez, com testes após cada etapa.
8. Testar autenticação/ACL, paginação, limites de payload, idempotência, isolamento, RLS e ausência de e-mails/cron/integrações externas.
9. Só depois avaliar handlers e preview operacional, mantendo produção e Vercel intactas.

## 6. Controles obrigatórios

- Service-role somente em servidor e somente no projeto de homologação.
- RLS habilitado em tabelas sensíveis; privilégios mínimos e sem acesso direto de `anon`/usuários autenticados quando o backend intermediário for responsável pelo acesso.
- Não criar usuário admin fictício com privilégios reais sem um fluxo de teste explicitamente isolado.
- Sem cron, e-mail, webhook, sincronização, chamadas Movidesk/Zenvia ou gravações reais nesta fase.
- Sem dados pessoais ou dados de produção.
- Definir limites de tamanho, paginação e rate limit antes de teste de carga; evitar consultas amplas e polling agressivo para proteger o plano Free.
- Toda operação destrutiva ou função com `SECURITY DEFINER` precisa de revisão individual e teste em transação reversível.
- Não executar qualquer alteração em `dvaaicqajlppuigeyejr`.

## 7. Bloqueio atual e decisão necessária

**Bloqueio:** o DDL original das tabelas-base não está no repositório versionado e não foi obtido do banco. Portanto, ainda não existe base confiável para produzir uma migration inicial compatível. Gerar SQL com tipos ou chaves presumidos pode quebrar os handlers ou criar uma falsa equivalência com produção.

**Próxima evidência necessária:** schema-only exportado pelo responsável do banco, contendo apenas definições (CREATE TABLE, constraints, índices, funções, triggers e políticas relevantes), sem dados e sem secrets. Alternativamente, o mantenedor pode fornecer o script original de instalação.

**Critério para avançar:** revisar essa evidência e então escrever a migration inicial para homologação. Esta proposta, sozinha, não deve ser aplicada pelo SQL Editor.

## 8. Estado desta alteração no GitHub

Este documento é apenas uma especificação de trabalho em branch de homologação. Não altera migrations existentes, código operacional, configuração Cloudflare, Vercel, Supabase, DNS ou secrets. O PR #250 deve permanecer aberto, em rascunho e sem merge.
