# Redesenho da rota production-flow para Cloudflare Workers Free

Status: **bloqueada para port direto**. Nenhuma consulta real, SQL, mudança de Edge Function ou alteração em produção foi executada.

## O que a rota atual faz

Fonte: `server/audit-production-flow.mjs` e `lib/production-flow.cjs`.

- Recebe período de até 366 dias.
- Busca até 20.000 linhas de `audit_direct_tickets` em páginas de 250: até **80 chamadas Supabase**.
- Busca o cadastro Movidesk de pessoas em páginas de 100, com limite de 5.000 registros: até **50 chamadas Movidesk**.
- Faz outras quatro leituras independentes: validação Auth, ACL `audit_users`, estado do backfill e estado da conciliação recente.
- Processa e ordena os históricos completos `ownerHistories` e `statusHistories` por chamado para reconstruir entradas, saídas, devoluções, finalizações e alertas.

Pior caso observado no código: **134 chamadas externas**, antes de contar reexecuções/retentativas. O handler também pode transportar payloads grandes e executar processamento proporcional a 20.000 chamados.

Isso excede o teto interno de 20 subrequests do Worker e pode exceder o limite gratuito de 10 ms de CPU. Aumentar o limite de subrequests ou reduzir apenas o número de páginas não corrige o custo de CPU nem o tráfego Supabase/Movidesk.

## Arquitetura-alvo recomendada

Não refazer a varredura no Worker. A consulta deve trabalhar sobre fatos já consolidados no Supabase.

1. **Reaproveitar o pipeline de sincronização existente** para registrar/atualizar fatos de movimentação quando os dados Movidesk já estiverem sendo sincronizados. Não criar novo cron, polling ou varredura adicional.
2. Criar, em homologação separada, uma tabela/view consolidada de eventos com campos mínimos: ticket_id, event_at, event_type, from_team, to_team, actor_id, actor_name, owner_id, owner_name, status, origem e source_synced_at.
3. Reaproveitar o cadastro de pessoas sincronizado no mesmo pipeline; não consultar até 5.000 pessoas na abertura do relatório.
4. Agregar por data e período no banco com RPC/read model indexado. A primeira resposta deve conter resumo diário, cobertura, alertas e no máximo 500 chamados relevantes.
5. Carregar o histórico completo de um chamado somente quando o usuário abrir “Ver histórico”, por consulta individual limitada e protegida.
6. Não apresentar um período como completo quando a cobertura de sincronização não estiver concluída ou estiver desatualizada.

## Contrato pretendido para o Worker

- GET somente leitura; intervalo obrigatório e máximo explícito de 31 dias por consulta inicial. Períodos maiores devem ser divididos pelo frontend em meses sem concorrência excessiva ou suportados por agregados anuais pré-computados.
- JWT validado e perfil `admin` ativo.
- Binding de rate limit exclusivo por IP, fail-closed.
- No máximo três chamadas HTTP externas sequenciais: Auth, ACL, RPC consolidada.
- CPU p95 inferior a 8 ms, teto configurado de 10 ms.
- Subrequests no máximo 3, sempre abaixo do limite interno de 20.
- Resposta comprimível limitada a 1 MB e 500 tickets. Histórico sob demanda individual, payload máximo 100 KB.
- `Cache-Control: private, no-store`; não cachear dados pessoais compartilhados.
- Nenhuma escrita, envio de e-mail, chamada Gemini, integração Movidesk/Zenvia em tempo real ou cron na requisição do relatório.

## Critérios de aceite em homologação

- Comparar resultados do read model com o cálculo atual para períodos amostrais e casos de transferência simultânea, devolução ao autor, origem desconhecida, fechamento interno e histórico incompleto.
- Garantir equivalência de totais e classificação; qualquer divergência bloqueia a troca.
- Testar 500 chamados, até 31 dias, payload de 1 MB e CPU p95 < 8 ms.
- Garantir que abrir/filtrar o relatório não refaça o backfill nem consulte o diretório Movidesk.
- Executar teste de volume multiusuário sem ultrapassar os limites do Worker Free ou os limites de tráfego aprovados do Supabase.
- Manter o relatório atual na Vercel até validação funcional e autorização explícita de corte.

## Estado

Nenhuma parte de `production-flow` foi adicionada ao allowlist do Worker. A rota continua retornando 404 no Worker de homologação e permanece disponível no ambiente atual até uma migração separada, validada e autorizada.
