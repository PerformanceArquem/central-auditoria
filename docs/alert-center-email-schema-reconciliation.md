# Alert Center email — schema preflight

## Objetivo
Preparar a homologação da função `alert-center-email-dispatch` sem alterar o banco de produção, destinatários, agenda, secrets ou envio de mensagens.

## Evidências observadas no projeto Supabase `yrergpnmxxcuggiassem`
- A função ativa consultada foi `alert-center-email-dispatch`, versão 2. Não considerar como confirmada a versão 12 citada em mensagem anterior.
- O inventário de todos os schemas não apresentou `audit_alert_email_settings`, `audit_email_recipients`, `audit_email_holidays`, `audit_triage_lookup_review`, `audit_alert_email_history` ou `audit_email_delivery_control`.
- A tabela `audit_email_sector_dispatches`, consultada pelo catálogo administrativo `email-report-catalog.js`, também não existe no projeto atual.
- O esquema público consultado contém `audit_direct_tickets`, `audit_direct_appointments`, `audit_recent_reconcile_state` e `audit_users`.
- `audit_recent_reconcile_state` usa a coluna `is_completed`; o código ativo consulta `completed`. Essa divergência precisa ser corrigida no código ou resolvida por contrato explícito antes do deploy.
- A tabela `audit_email_recipients` é consumida pelo catálogo administrativo e pela função de dispatch, mas não foi encontrada uma migração de criação correspondente no histórico atual do banco nem no histórico de commits pesquisado no repositório. A busca de commits pelo identificador retornou apenas um commit que adiciona a coluna `cc_recipients` à tabela pré-existente `audit_ticket_charge_history`; ele não cria a tabela de destinatários.
- O catálogo espera registros com nome, e-mail, setor(es), permissões de frequência, status e vínculos de colaboradores. Esses dados não podem ser reconstruídos com segurança a partir do código consumidor.
- A Edge Function `alert-center-recipients` encontrada em branch histórica consulta perfis ativos do Movidesk em modo somente leitura; ela não recupera o cadastro corporativo de destinatários nem os vínculos e permissões esperados pelo catálogo. Não é fonte substituta.
- O SQL `ops/alert-center-email-six-sectors.sql` cria configurações e histórico, mas depende de `audit_email_recipients` e insere seis UUIDs fixos. Não aplicar esse script até reconciliar a origem dos cadastros e validar os seis vínculos reais.
- A busca de código, branches e commits disponíveis não localizou uma fonte canônica confirmada para esses seis destinatários. Portanto, nenhum endereço ou UUID deve ser inferido a partir de scripts antigos.
- O histórico `supabase_migrations.schema_migrations` do projeto contém nove versões com nomes que não correspondem integralmente ao diretório de migrações da branch `main`. A divergência precisa ser conciliada antes de considerar qualquer migração como aplicada ou pendente.
- A migração `20261127133000_triage_lookup_review.sql` está marcada como preparada para revisão e não deve ser aplicada automaticamente.


- Uma nova inspeção da branch histórica `feat/matriz-distribuicao-emails` confirmou que `email-report-catalog.js` não contém a matriz de destinatários: ele consulta `audit_email_recipients` e `audit_email_sector_dispatches` em tempo de execução. Os endereços literais encontrados nesse arquivo são usados apenas para rótulos de apresentação relacionados a anexos e a uma exceção de frequência; não formam um cadastro completo nem comprovam os vínculos por setor.
- O SQL histórico `ops/alert-center-email-six-sectors.sql` contém seis UUIDs associados aos nomes dos setores, mas a tabela referenciada `audit_email_recipients` não existe no banco atual. Como não há como confirmar a quem esses UUIDs pertencem, eles permanecem evidência histórica não validada e não podem ser usados como cadastro.
- A inspeção da tabela `audit_monitoria_manager_routes` também não recuperou destinatários: não há linhas cadastradas. Ela é uma estrutura de roteamento de alertas de monitoria, não substitui o catálogo de relatórios.


- A inspeção de `apps-script/central-auditoria-emails-completo.gs` na branch histórica confirmou que o Apps Script recebe `email`, assunto e conteúdo no payload autenticado; não mantém cadastro próprio de destinatários, setores ou frequências. A validação de cópias corporativas também não substitui a matriz administrativa. Portanto, o Apps Script não é a fonte canônica dos destinatários.
- A matriz esperada está representada no catálogo administrativo `email-report-catalog.js`, que lê os registros de `audit_email_recipients` e o histórico de `audit_email_sector_dispatches` diretamente do banco. Os testes do catálogo usam dados fictícios e comprovam apenas o comportamento da interface, não a existência nem a identidade dos cadastros reais.
- O arquivo histórico do Apps Script contém rotinas de anexos PDF/XLSX. Esse legado não faz parte do escopo aprovado para os relatórios atuais, que são somente por e-mail, sem PDF, XLSX ou anexos; não executar nem usar esses testes como critério de homologação desta entrega.


- A revisão de `supabase/migrations/20261110124920_report_delivery_calendar.sql` confirmou que essa migração pressupõe que `audit_email_recipients` e `audit_email_sector_dispatches` já existam: ela apenas adiciona colunas, altera uma constraint e atualiza cadastros existentes. Não cria nenhuma das duas tabelas nem registra os destinatários iniciais. Isso explica por que encontrar essa migração no repositório não comprova que o cadastro foi instalado.
- A branch histórica `feat/recipient-collaborator-selection` adiciona somente a lógica de seleção/filtragem de colaboradores (`recipient-collaborators.ts`) e seus testes. Ela espera que os registros de destinatários já existam; não contém a criação da tabela nem a tela de cadastro inicial.
- A branch histórica `feat/central-emails-setores-gestores` contém arquivos de API e interface geral, mas não inclui migração nem cadastro de destinatários. A busca nas branches relacionadas ao catálogo também não localizou uma migração criadora para essas tabelas.
- Conclusão atual mais precisa: o repositório documenta consumidores e alterações incrementais de um cadastro pré-existente, mas não preserva a migração/fonte de provisionamento inicial. A tela administrativa do catálogo é leitora/editora de frequências, não cria destinatários; portanto, ainda não há evidência de que ela tenha sido a origem do cadastro inicial.

## Arquivo de validação
`ops/validate-alert-center-email-prerequisites.sql` é somente leitura. Ele lista relações, colunas e a função RPC necessários, marcando cada item como OK ou MISSING. Não cria objetos, não altera dados e não envia e-mails.

## Plano de correção — ainda não aplicado
1. Recuperar a fonte canônica dos destinatários e o contrato completo de `audit_email_recipients`; validar a origem dos seis cadastros sem expor e-mails nem inventar IDs.
2. Reconciliar o histórico de migrações do projeto com o estado real do schema antes de preparar qualquer DDL.
3. Corrigir o contrato `is_completed` versus `completed` e adicionar teste automatizado de integração para a leitura do checkpoint.
4. Definir e validar as dependências ausentes: configurações por setor, feriados, revisão de chamados, histórico, snapshot e tabela de histórico do catálogo administrativo.
5. Garantir que chamados deletados e chamados de homologação sejam excluídos da consulta e de qualquer pontuação ou relatório.
6. Implementar leitura direta Movidesk paginada e limitada, com tratamento de falhas por lote; não marcar como sincronizado um chamado que não foi confirmado na API.
7. Validar prévia em ambiente isolado com destinatários fictícios e provedor simulado. A prévia deve mostrar setores inativos como desabilitados sem abortar a consulta; dispatch deve continuar recusando setores inativos.
8. Somente após revisão e aprovação separadas, planejar migração/deploy. Nenhum envio real deve ser feito durante homologação.

## Situação da revisão
- PR #295 permanece em rascunho, sem merge.
- O status check retornado para o último commit registra falha no check Vercel, com destino à página de conta bloqueada. Isso não comprova falha do código nem autoriza considerar o build/deploy concluído.
- A atualização desta documentação não altera a aplicação nem o banco.

## Restrições
- Não executar `dispatch`, não chamar o provedor Gmail/Apps Script e não enviar mensagens.
- Não ativar Inteligência nem modificar qualquer destinatário.
- Não alterar cron, secrets, RLS, tabelas ou dados de produção nesta etapa.
- Manter JWT obrigatório.

- A busca cronológica de commits por "recipient" localizou as primeiras alterações de interface em 05/11/2026 (`a6cbea813d3b98f1714e1fa0003926867952e76a`) e as alterações de gestão/remoção de destinatários em 06/11/2026 (`1c39b7e387cb7c42c66b4f01329bd8ad3464dfd0`, `faf00e903e02151b3ec5a3fde423a134c3ff1170`). Os diffs mostram a interface consultando `audit_email_recipients` e, depois, operações de leitura/remoção/edição sobre essa relação; não mostram criação da tabela nem provisionamento inicial dos registros.
- O primeiro diff cronológico recuperado para essa funcionalidade já pressupõe a existência do cadastro. Isso reforça a hipótese de que a tabela e seus dados foram provisionados fora do histórico versionado disponível (por exemplo, operação administrativa/manual ou artefato externo), mas não permite afirmar qual mecanismo foi usado nem recuperar identidades.
- O histórico do banco consultado pelo Supabase lista nove migrações aplicadas, de 08/12/2026 a 16/12/2026, sem uma migração de criação do catálogo de destinatários. A migração `20261110124920_report_delivery_calendar.sql` do repositório também pressupõe as duas tabelas já existentes e apenas altera colunas/constraints e registros existentes.
- Resultado da investigação histórica até aqui: não foi encontrada evidência suficiente para reconstruir com segurança a origem ou o conteúdo do cadastro inicial. A correção deve aguardar uma fonte externa verificável (backup/exportação administrativa/registro de provisionamento) ou uma confirmação operacional dos responsáveis pelos destinatários; não preencher a tabela com UUIDs ou e-mails inferidos.

## Descoberta decisiva — rota Cloudflare de produção e base histórica

A inspeção somente leitura da configuração Cloudflare esclareceu qual dos projetos Supabase está no caminho publicado:

- O Worker público `central-auditoria` não possui `SUPABASE_URL` próprio. Sua única vinculação de serviço é `HOMOLOGATION`, direcionada ao Worker `central-auditoria-homologacao`, ambiente `production`.
- O código publicado do Worker `central-auditoria` contém o proxy `env.HOMOLOGATION.fetch(request)`; portanto, encaminha as requisições para o serviço vinculado, apesar do nome histórico “homologacao”.
- A configuração do Worker de destino `central-auditoria-homologacao` contém `SUPABASE_URL` apontando para o projeto histórico `dvaaicqajlppuigeyejr`. A leitura filtrou e retornou apenas a URL pública do projeto e os nomes/tipos das vinculações; nenhum valor de segredo foi consultado ou exibido.
- Assim, a rota publicada em `central-auditoria.performance-6d5.workers.dev` passa pelo Worker `central-auditoria-homologacao` e utiliza o projeto Supabase histórico. Esta é a configuração Cloudflare observada; não houve chamada funcional de envio nem alteração de serviço.

### Estado confirmado do Supabase histórico usado pela rota publicada

- `audit_email_recipients`: 17 cadastros, sendo 13 ativos e 4 inativos.
- `audit_email_sector_dispatches`: 347 registros; resumo agregado de status: 296 `sent`, 50 `failed` e 1 `processing`.
- `audit_alert_email_settings`: 6 configurações, todas habilitadas. Uma delas aponta para um destinatário atualmente inativo; preservar essa divergência para revisão, sem reativar ou trocar o vínculo automaticamente.
- `audit_alert_email_history`: 92 registros.
- RPC `audit_alert_email_snapshot()` existe.
- `audit_recent_reconcile_state` usa a coluna `completed`, compatível com a consulta encontrada no código implantado nessa base. No projeto `yrergpnmxxcuggiassem`, a coluna encontrada é `is_completed`, incompatível com essa consulta.
- Edge Functions no projeto histórico: `audit-email-dispatch` versão 203 (com `verify_jwt:false`) e `alert-center-email-dispatch` versão 12 (com JWT obrigatório). O código ativo de `audit-email-dispatch` consulta as tabelas de destinatários, despachos e controle de entrega. A função com JWT desabilitado exige revisão de segurança separada; não foi invocada.
- A tabela de destinatários contém registros criados a partir de 05/11/2026, enquanto o histórico de migrações rastreado no projeto começa em 06/11/2026. A criação original continua ausente do histórico versionado, mas os registros e a estrutura existem na base que a rota de produção utiliza.

### Correção da conclusão anterior

A conclusão anterior de que o projeto `dvaaicqajlppuigeyejr` era apenas uma fonte histórica candidata foi superada pela inspeção da rota Cloudflare: ele é o backend indicado pela configuração publicada atualmente. O projeto `yrergpnmxxcuggiassem` não aparece como destino direto do Worker público e não deve ser tratado como produção ativa sem evidência adicional.

**Próxima ação segura:** manter o cadastro de `dvaa...` como fonte operacional existente e preparar, separadamente, a reconciliação do projeto `yrerg...` apenas se houver decisão explícita de migração. Não copiar dados, não trocar bindings, não aplicar migrations, não alterar status/frequências e não publicar novas versões nesta etapa.

Nenhum dado, configuração, segredo, agendamento ou envio foi alterado durante esta verificação.

### Autorização própria da Edge Function `audit-email-dispatch`

- A versão 203 está configurada com `verify_jwt:false`, mas a leitura do handler não mostrou ações administrativas abertas sem autenticação: ações administrativas chamam `isAdmin(req)`, que exige Bearer token válido em `/auth/v1/user` e confirma o usuário ativo com papel `admin` em `audit_users`.
- Ações internas de `dispatch`, `prepare`, `dispatch_noon_partial`, `dispatch_weekly_preliminary`, `timing_probe` e `ticket_charge_notes_dispatch` exigem o cabeçalho `x-report-secret` igual ao segredo interno `REPORT_CRON_SECRET`; ações desconhecidas são recusadas.
- Isso indica uma camada de autorização própria e explica por que o indicador `verify_jwt:false` isoladamente não comprova acesso anônimo irrestrito. Ainda assim, antes de qualquer nova publicação, revisar a origem e proteção do segredo de cron, a lista de chamadores, a matriz de ações e os logs. Não trocar para `verify_jwt:true` sem validar os chamadores agendados, pois isso pode interromper a rotina interna.
- A inspeção foi apenas estática/read-only: não foram chamados `dispatch`, `prepare`, `timing_probe`, `ticket_charge_notes_dispatch` ou qualquer ação da Edge Function, e nenhum segredo foi lido.


## Verificação direta do backend efetivamente publicado — 23/12/2026

A configuração do Worker publicada encaminha para o Worker de serviço vinculado, cujo `SUPABASE_URL` aponta para `dvaaicqajlppuigeyejr`. A inspeção das Edge Functions e do schema foi realizada em modo somente leitura nesse projeto, usando a conta Supabase autorizada.

### Versões e autenticação observadas

- `alert-center-email-dispatch`: versão 12, `verify_jwt=true`.
- `audit-email-dispatch`: versão 203, `verify_jwt=false`. O código possui autenticação administrativa própria por sessão Supabase + registro ativo `audit_users.role=admin` para ações administrativas; rotinas de cron exigem `REPORT_CRON_SECRET`; o processador de notas internas também exige o segredo. CORS não é tratado como autenticação.
- A versão implantada de `alert-center-email-dispatch` difere da cópia na branch de reconciliação: a implantada usa a chave administrativa compatível com `SUPABASE_SECRET_KEYS`/service key e tem regras adicionais na prévia. Não substituir a versão implantada por uma cópia antiga da branch sem primeiro reconciliar todos os arquivos e dependências.

### Schema efetivo

A inspeção de `information_schema.columns`, `pg_class` e `pg_proc` confirmou no projeto ativo as relações consultadas pelas duas funções, incluindo:
- Cadastro e distribuição: `audit_email_recipients`, `audit_email_sector_dispatches`, `audit_email_prepared_reports`, `audit_alert_email_settings`, `audit_alert_email_history`, `audit_email_holidays`.
- Controles e sincronização: `audit_email_delivery_control`, `audit_direct_sync_state`, `audit_incremental_state`, `audit_recent_reconcile_state`, `audit_triage_lookup_review`.
- Relatórios e exclusões: `audit_reporting_tickets`, `audit_reporting_appointments`, `audit_reporting_excluded_ticket_ids`, `audit_direct_tickets`, `audit_direct_appointments`.
- Cobranças e perfis: `audit_ticket_charge_history`, `audit_ticket_charge_validations`, `audit_ticket_charge_internal_notes`, `audit_movidesk_note_profiles`, `audit_users`.
- RPCs presentes: `audit_alert_email_snapshot()`, `audit_set_email_delivery_paused(boolean,bigint,uuid)`, `audit_claim_ticket_charge_note()`.

O checkpoint `audit_recent_reconcile_state` no backend publicado possui a coluna `completed`, exatamente como as funções implantadas consultam. A coluna `is_completed` observada no projeto `yrerg...` não representa o contrato do backend que atende a URL publicada.

### Exclusão de chamados

- A RPC `audit_alert_email_snapshot()` exclui chamados fechados, cancelados, marcados como deletados, fora dos seis setores e presentes em `audit_reporting_excluded_ticket_ids`.
- A view `audit_reporting_appointments` considera apenas apontamentos válidos e exclui IDs da view de exclusão.
- A view `audit_reporting_excluded_ticket_ids` combina `audit_homologation_ticket_ids` com o chamado técnico `TM-HOMOLOG-001`.
- `audit_reporting_tickets` também exclui esses IDs. O código de alertas ainda verifica `isDeleted`, encerramento e cancelamento no payload.
- A leitura da definição dessas views/RPCs foi somente leitura; nenhum dado foi alterado.

### Bloqueio necessário antes da homologação

Foi identificado um defeito fail-open em `alert-center-email-dispatch` versão 12:
- A função marca `directUnavailable=true` quando existem mais de 50 chamados desatualizados, quando o token Movidesk não está configurado ou quando a leitura direta falha.
- O indicador é devolvido na prévia, mas não é usado como condição impeditiva antes do bloco de envio.
- Portanto, o dispatch pode prosseguir usando o snapshot local mesmo sem confirmar a atualização direta dos chamados elegíveis.

Correção proposta: manter a prévia disponível com o indicador de indisponibilidade explícito, mas interromper o dispatch com resposta não-success/HTTP 503 sempre que `directUnavailable===true`. Em seguida, implementar leitura paginada em lotes limitados, com confirmação por ID e sem marcar como sincronizado qualquer chamado não confirmado. Não aplicar esta correção diretamente em produção nesta etapa.

### Estado da investigação

- A leitura de código e schema foi somente leitura; não houve chamada de `preview`, `dispatch`, Gmail/Apps Script, nem teste de envio.
- Nenhuma migration, alteração de destinatário, cron, secret, RLS, dado ou função foi aplicada.
- A branch contém a documentação de diagnóstico; o PR permanece em rascunho até revisão técnica da correção fail-closed e reconciliação da cópia do código com a versão implantada.


### Agendamentos e segredo de cron — inspeção somente leitura

A consulta a `cron.job` confirmou estes agendamentos ativos no backend publicado:
- `audit-alert-email-six-sectors`: `30-35 11 * * 1-5` UTC, equivalente a 08h30–08h35 em Brasília; chama `alert-center-email-dispatch`.
- `audit-email-dispatch-9h`: `0-56/4 12 * * 1-5` UTC; chama `audit-email-dispatch`.
- `audit-email-management-8h`: `2-58/4 12 * * 1-5` UTC; chama `audit-email-dispatch`.
- `audit-report-prepare-8h`: `1-57/4 10-12 * * 1-5` UTC; chama `audit-email-dispatch`.
- `audit-ticket-charge-notes`: `*/5 12-21 * * 1-5` UTC; chama a rotina de notas internas de cobrança.
- `intelligence-triage-weekdays-09h`: `0 12 * * 1-5` UTC; chama a função de triagem.

A leitura dos comandos foi feita com valores literais ocultados. Os jobs que chamam funções protegidas usam `net.http_post`, configuram o cabeçalho `x-report-secret` e consultam o segredo pelo Vault. Foi confirmado apenas o nome do registro `report_cron_secret`; o valor do segredo não foi lido, exibido nem alterado.

Os agendamentos foram apenas inspecionados: nenhum job foi executado, pausado, reprogramado ou alterado. A existência do segredo no Vault e sua referência pelos jobs não substituem a revisão da rotação, permissões e do ciclo de vida do segredo.


### Estado operacional dos controles (consulta somente leitura)

- O controle global `audit_email_delivery_control` está com `paused=false`, revisão 3. Isso significa que a chave global não está pausada; não significa, isoladamente, que o envio esteja habilitado por todas as flags e condições do código.
- Há seis configurações setoriais marcadas como habilitadas; uma delas aponta para destinatário inativo. A função de dispatch valida o cadastro ativo antes do envio e deve falhar fechado para esse vínculo. Não corrigir o registro automaticamente.
- Existem 13 destinatários ativos e 4 inativos no cadastro atual.
- Os jobs de cron de alertas e relatórios estão ativos. Os horários e a existência do segredo no Vault foram consultados sem ler seu valor. Nenhum job foi executado nem modificado.
- Como o controle global não está pausado e o cron de alertas está ativo, o defeito fail-open identificado merece correção prioritária antes do próximo ciclo agendado. Esta etapa não aplicou hotfix, pois o escopo autorizado continua sendo preparar e revisar a correção, sem alteração de produção.


### Correção fail-closed preparada — 23/12/2026

A branch foi atualizada com base no código efetivamente implantado da função versão 12, e não na cópia antiga que estava anteriormente no PR.

- `supabase/functions/alert-center-email-dispatch/index.ts` foi sincronizado com a versão implantada, incluindo a resolução de chave administrativa por `SUPABASE_SECRET_KEYS` e as regras de prévia presentes em produção.
- `alert-center/email-policy.mjs` foi sincronizado com a versão implantada.
- Foi adicionado o helper puro `dispatchFreshness(action,directUnavailable)`.
- No handler, a barreira é executada imediatamente após a tentativa de leitura direta do Movidesk e antes da avaliação, montagem de destinatários, reserva de idempotência ou chamada ao provedor.
- Para `dispatch` com `directUnavailable=true`, a função retorna HTTP 503 com mensagem explícita de bloqueio. A prévia permanece informativa e não é bloqueada por esse helper.
- Foram adicionados três testes unitários cobrindo dispatch indisponível, prévia indisponível e dispatch com atualização concluída/não necessária.
- Comparação posterior confirmou que o índice e a política da branch são idênticos às versões implantadas, descontando apenas o helper/barreira novos.
- Nenhuma função foi publicada, nenhum job executado e nenhum dado ou configuração de produção foi alterado.

**Validação pendente:** o GitHub não retornou workflow run associado ao evento `pull_request` para o head atual; portanto, os testes adicionados ainda não têm resultado automatizado confirmado. A leitura paginada do Movidesk acima de 50 IDs também permanece pendente. Até que isso seja implementado e testado, o envio fica intencionalmente bloqueado quando o volume desatualizado exceder o limite de leitura direta.


### Limites oficiais da API Movidesk e decisão para paginação — 23/12/2026

Consulta à documentação oficial atual da API de Tickets confirmou:
- Limite geral de **10 requisições por minuto** para as APIs de Tickets e Tickets/Past.
- Após três requisições com erro na API de Tickets, a Movidesk pode responder com HTTP 429 e bloquear novas consultas por 60 segundos; erros repetidos ampliam o bloqueio para 120 e depois 300 segundos. O header `retry-after` informa a espera.
- `/tickets` cobre tickets atualizados nos últimos 90 dias; tickets mais antigos devem ser consultados em `/tickets/past`.
- O filtro OData aceita `$filter`, `$top`, `$skip`, `$orderby`; a documentação recomenda filtros incrementais por ID em cenários de alto volume, pois `$skip` pode causar timeout.
- A consulta de lista tem limite de 1.000 resultados por resposta. O helper atual já divide IDs em grupos de até 50, consulta as duas rotas e ainda pode fazer até três GETs individuais de fallback por grupo.

Referências oficiais consultadas:
- https://atendimento.movidesk.com/kb/pt-br/article/256/movidesk-ticket-api
- https://atendimento.movidesk.com/kb/pt-br/article/446011/movidesk-ticket-api-past
- https://atendimento.movidesk.com/kb/pt-br/article/122106/criaratualizar-artigo

**Decisão de segurança:** não implementar um loop irrestrito de lotes de 50. Um lote pode consumir até duas chamadas de lista e o fallback atual pode elevar esse número; várias iterações podem exceder a cota de 10/minuto ou acionar o bloqueio por falhas. Além disso, a leitura direta atual atualiza apenas o snapshot em memória durante a execução e não persiste um cursor de progresso. Portanto, dividir 2.000 IDs em muitos lotes não cria progresso durável entre execuções.

**Caminho técnico recomendado antes de liberar paginação completa:**
1. Remover ou redesenhar o fallback individual para que a quantidade máxima de chamadas por lote seja determinística e contabilizada.
2. Definir um orçamento de requisições por execução com margem para outras rotinas que usam o mesmo token; respeitar `retry-after` e interromper imediatamente em 429 ou falha.
3. Para volumes que não caibam no orçamento de uma execução, usar um checkpoint durável por ID/lote (ou aproveitar um fluxo de sincronização existente que já persista o resultado), sem reutilizar indevidamente o estado de outro job.
4. Só considerar a consulta concluída quando cada ID estiver confirmado como encontrado ou encaminhado explicitamente para revisão; qualquer lote incompleto mantém `directUnavailable=true` e bloqueia o dispatch.
5. Não alterar schema, cron, token, secrets ou produção nesta etapa. Antes de criar checkpoint, identificar se já existe uma estrutura com semântica compatível e apresentar a mudança necessária para revisão.

**Estado desta etapa:** investigação/documentação somente. Nenhuma requisição foi enviada à API Movidesk; nenhum teste de envio foi executado; nenhum dado, função, job ou segredo foi alterado. A barreira fail-closed permanece na branch.


### Revisão dos checkpoints Movidesk já existentes — 23/12/2026

A leitura estática das três funções ativas confirmou que já existem mecanismos de checkpoint, mas eles têm finalidades específicas e não podem ser reaproveitados automaticamente para a confirmação por ID do Alert Center:

- `movidesk-incremental-sync` (versão 12) usa `audit_incremental_state`, `audit_incremental_claim` e `audit_incremental_finish`. Seu cursor é um offset de janela por `lastUpdate`; cada lote lista até 5 tickets e depois busca o detalhe individual de cada um. Ele atualiza `audit_direct_tickets` e os apontamentos.
- `movidesk-recent-appointments` (versão 12) usa `audit_recent_reconcile_state`, `audit_recent_claim` e `audit_recent_finish`. O cursor percorre tickets que possuem apontamentos dentro de um intervalo de datas; cada lote lista até 10 tickets e depois consulta até 10 detalhes individuais. Não é uma fila de todos os IDs desatualizados do Alert Center.
- `movidesk-direct-sync` (versão 16) usa `audit_direct_sync_state`, `audit_direct_claim_batch` e `audit_direct_finish_batch`. Seu offset é do backfill histórico global, com até 5 tickets por lote e leituras individuais dos detalhes.
- Esses checkpoints garantem progresso idempotente dentro de seus próprios fluxos, mas seus critérios de seleção não garantem que cada ID selecionado como desatualizado pelo Alert Center tenha sido verificado na execução atual. Reutilizá-los como se fossem uma fila de IDs do Alert Center poderia liberar envio sem confirmação do conjunto correto.
- A rotina recente de apontamentos pode fazer uma consulta de listagem mais até 10 consultas individuais em um lote; isso pode alcançar 11 chamadas de Tickets em uma execução. Diante do limite oficial de 10/minuto, esse caminho também merece revisão de orçamento de chamadas em tarefa própria. Não foi alterado nesta PR.

**Conclusão:** não existe, entre os três checkpoints inspecionados, um cursor com semântica equivalente a “IDs stale selecionados para este dispatch e confirmação individual de cada ID”. O caminho seguro para paginação integral exige uma fila/checkpoint específico, ou uma mudança explícita e revisada no pipeline de sincronização para persistir os resultados dos IDs exatos antes do dispatch. Como isso pode exigir alteração de schema/RPC e impactar o cron, fica fora da alteração automática desta etapa.

Nenhuma função foi chamada, nenhum cron foi executado e nenhum dado foi modificado durante esta inspeção.


### Paginação limitada implementada na branch — 23/12/2026

Foi implementada uma primeira ampliação segura, sem alterar schema, RPCs, cron ou produção:

- `readTriageHistories` agora aceita até **100 IDs únicos** por execução e divide a seleção em grupos de até 50.
- Cada grupo consulta `/tickets` e, para os IDs ainda ausentes, `/tickets/past`.
- O fallback por GET individual é limitado a **três tentativas no total**, não três por grupo.
- Orçamento máximo determinístico: **4 consultas de lista + 3 GETs individuais = 7 requisições** por execução.
- HTTP 429 encerra imediatamente a leitura; não há retry automático. Falhas ou seleção acima de 100 IDs mantêm o bloqueio fail-closed.
- O handler do Alert Center permite essa leitura quando a seleção stale do setor tem até 100 IDs. Acima disso, `directUnavailable` permanece verdadeiro e o dispatch não envia.
- Nenhum ID é considerado confirmado sem resposta compatível com o próprio ID. IDs ausentes continuam direcionados para revisão e excluídos dos alertas, conforme a lógica existente.

**Testes executados:** `node --test alert-center/triage-live-reader.test.mjs` — 10 testes aprovados, incluindo paginação de 75 IDs em dois grupos, teto de 7 requisições, rejeição de 101 IDs, fallback global e interrupção em HTTP 429. Os testes foram executados sobre cópias exatas dos arquivos da branch no ambiente de trabalho; o CI do GitHub ainda precisa executar/confirmar o commit.

**Limite conhecido:** seleções acima de 100 IDs ainda bloqueiam o envio. A paginação retomável entre execuções exigiria checkpoint específico e alteração de banco/RPC; não foi introduzida nesta etapa. Nenhuma chamada real ao Movidesk foi feita e nenhum e-mail foi enviado.


### Progresso incremental acima de 100 IDs — 23/12/2026

A etapa foi acelerada sem criar tabela, RPC, migration ou alterar cron:

- O Alert Center agora seleciona o primeiro lote de até **100 IDs stale** por setor em cada execução.
- Quando há mais de 100, consulta e faz upsert dos tickets confirmados em `audit_direct_tickets`, preservando `payload`, `created_at_source`, `last_update_source`, `closed_at_source` e `source_synced_at`. O mapeamento segue o mesmo contrato usado pelas rotinas incrementais e de backfill existentes.
- Se ainda houver IDs restantes, a execução termina com bloqueio HTTP 503 **depois de persistir o lote confirmado**. Na próxima execução agendada daquele setor, o snapshot já contém o novo `source_synced_at`; os IDs atualizados deixam de ser stale e o próximo lote avança.
- Assim, uma seleção de 237 IDs é processada em lotes de 100, 100 e 37 nas execuções seguintes, sem repetir indefinidamente o primeiro lote. O envio só é liberado quando não restarem IDs stale sem leitura confirmada.
- Prévia continua sem persistir dados. HTTP 429, falha de API, falha de upsert ou seleção inválida mantém o bloqueio. Não há envio parcial.
- Não foi necessário criar checkpoint novo: o próprio `source_synced_at` da tabela `audit_direct_tickets` já é o estado durável de sincronização usado pelo snapshot. O fluxo é idempotente por `ticket_id`.

**Validação local:** `node --test alert-center/triage-live-reader.test.mjs` — **14 testes aprovados**, cobrindo limites de lote, retomada por fatias, teto de requisições, 429, validação de IDs e mapeamento do upsert. Testes são unitários com respostas simuladas; nenhuma consulta real ao Movidesk foi feita.

**Limite operacional:** cada setor processa até 100 IDs stale por execução agendada. O job de seis setores permanece inalterado e executa cada setor uma vez no seu minuto da janela; portanto, grandes volumes avançam a cada ciclo diário até serem totalmente reconciliados. Não foi alterada a frequência do cron.


**Verificação do checkpoint já existente:** a definição ativa de `audit_alert_email_snapshot()` foi consultada em modo somente leitura. Ela lê diretamente `audit_direct_tickets` e devolve `source_synced_at`; portanto, o upsert dos tickets confirmados atualiza exatamente o estado consumido pelo próximo ciclo. A função também mantém os filtros atuais de chamados encerrados, cancelados, excluídos e IDs de homologação. Não foi alterada.


### Otimização adicional do lote — 23/12/2026

Após validar o tamanho da consulta OData, o teto foi ampliado de 100 para **200 IDs por execução**, mantendo o mesmo orçamento máximo de **7 requisições**: duas fatias de até 100 IDs, cada uma consultando `/tickets` e, se necessário, `/tickets/past`, mais até três GETs individuais globais. O limite de 200 também foi aplicado à seleção incremental retomável. A consulta individual de fallback continua sem retry e HTTP 429 interrompe imediatamente.

Com isso, cada setor pode reconciliar até 200 IDs stale por ciclo agendado, em vez de 100, sem elevar o teto de requisições por execução. Testes unitários atualizados: **14/14 aprovados**. A validação continua simulada, sem chamadas reais à API.


### Correção de integridade da leitura direta — 23/12/2026

A revisão de homologação encontrou dois defeitos na implementação do lote ampliado, corrigidos antes de qualquer publicação:

- O escape da expressão regular dos helpers de persistência e divisão de lotes foi corrigido para validar IDs numéricos reais. Antes da correção, a validação rejeitaria IDs válidos.
- O import do arquivo de testes passou a incluir `directTicketUpserts` e `splitDirectRefreshIds`, usados nos testes.
- A seleção de campos da Movidesk agora inclui `createdDate`, `lastUpdate`, `slaSolutionDate`, `slaSolutionDateIsPaused`, `closedIn`, `canceledIn`, `isDeleted` e `clients`, além dos campos de histórico já consultados. Isso preserva as datas e permite que a avaliação posterior descarte chamados cancelados, excluídos ou encerrados usando os campos efetivos do ticket atualizado.
- A função de avaliação já filtra `closed_at_source`, `closedIn`, `canceledIn`, `isDeleted` e status de encerramento; a leitura direta passa agora os campos necessários para esses filtros.

**Validação repetida após as correções:** 14 testes unitários executados com Node 26 em ambiente local isolado, com respostas Movidesk simuladas — **14 aprovados, 0 falhas**. Nenhuma chamada real à API foi feita.


**Complemento de compatibilidade com o contrato oficial Movidesk:** a leitura direta também expande `clients` para preservar os dados do solicitante. A avaliação agora considera o `baseStatus` oficial além do status personalizado, descartando os estados-base `Canceled`, `Resolved` e `Closed`, mesmo que o texto do status personalizado esteja diferente. A documentação oficial confirma esses valores e os campos de data/SLA; também descreve `canceledIn` e `isDeleted` no retorno de ticket. A nova regressão cobre os três estados-base.


### Retomada sem starvation de chamados em revisão — 23/12/2026

Foi identificado que IDs que retornam 404 ou não aparecem na consulta permaneciam no início da seleção por estarem em revisão, podendo ocupar repetidamente o mesmo lote e atrasar os demais chamados. A correção agora lê `last_checked_at` da tabela existente `audit_triage_lookup_review`:

- Um ID em revisão continua excluído dos alertas.
- A consulta direta só tenta novamente esse ID após 24 horas desde a última verificação (ou imediatamente quando não há data válida).
- IDs restantes, ainda não revisados, continuam avançando nos lotes de até 200 por setor.
- Quando um ID passa a ser localizado, a revisão é encerrada e ele volta a ser avaliado normalmente, respeitando as regras de exclusão.
- Não houve criação de tabela ou RPC; usa somente a coluna já existente `last_checked_at`.

**Validação local atualizada:** 15 testes unitários com Node 26, todos aprovados, incluindo a prevenção de starvation. As respostas da API continuam simuladas; nenhuma chamada real foi feita.


### Limite final ajustado para convivência com os syncs existentes — 23/12/2026

A inspeção somente leitura dos jobs ativos mostrou que `movidesk-sync-5min`, `movidesk-incremental-15min` e `movidesk-recent-daytime-5min` também podem executar durante a janela do Alert Center (11:30–11:35 UTC). Como a Movidesk limita a API a 10 requisições por minuto, o teto anterior de até 7 chamadas por setor poderia disputar excessivamente a cota com esses syncs.

**Comportamento final da branch:**
- Até **100 IDs por setor e por execução**.
- No máximo **2 chamadas de listagem**: `/tickets` e, apenas para IDs ausentes, `/tickets/past`.
- Removidos os GETs individuais de fallback.
- HTTP 429 continua interrompendo imediatamente e o dispatch permanece fail-closed.
- O restante dos IDs avança nas próximas execuções, com o cooldown de 24 horas para itens em revisão evitando starvation.
- Isso reduz a pressão adicional do Alert Center, mas não garante sozinho a cota global enquanto os outros syncs concorrem; um limitador global compartilhado exigiria coordenação adicional entre funções/jobs. Nenhum cron foi alterado.

**Validação local final do leitor:** 13 testes com Node 26, **13 aprovados e 0 falhas**, usando respostas simuladas. A regressão de `baseStatus` foi adicionada ao conjunto `email-policy.test.mjs`, mas ainda depende de execução conjunta no pipeline/ambiente do repositório. Não houve CI registrado, consulta real à Movidesk ou deploy.


### Limitador global compartilhado da API Movidesk — 23/12/2026

A inspeção dos três cron jobs de sincronização confirmou concorrência com a janela do Alert Center. Os checkpoints existentes controlam lotes e leases, mas não compartilham orçamento de requisições. Foi preparada uma solução comum para as quatro Edge Functions:

- `alert-center-email-dispatch`
- `movidesk-incremental-sync`
- `movidesk-direct-sync`
- `movidesk-recent-appointments`

**Mecanismo preparado:**
- Nova RPC `audit_movidesk_rate_limit`, protegida por `SECURITY DEFINER`, executável somente por `service_role`.
- Tabela privada `audit_movidesk_api_rate_limit`, sem acesso para `anon` ou `authenticated`.
- Janela deslizante real de 60 segundos, serializada por advisory transaction lock; não é janela fixa que permitiria rajadas na virada do minuto.
- Orçamento compartilhado de **8 chamadas por 60 segundos** para todas as funções, deixando duas chamadas de margem em relação ao limite documentado de 10/minuto.
- Cada função adquire um slot imediatamente antes de cada chamada Movidesk. Se o limite for atingido, recebe o tempo de espera e não chama a API. Se a RPC/tabela estiver indisponível, a função falha fechada.
- O Alert Center continua bloqueando o envio quando a leitura direta não pode ser concluída; não há envio parcial.
- Compatibilidade com chaves JWT de service role e chaves secret `sb_secret_`.

**Arquivos preparados na branch:**
- `supabase/migrations/20261223180000_movidesk_global_rate_limit.sql`
- `supabase/functions/_shared/movidesk-rate-limit.ts`
- Testes do helper e da barreira de chamadas no leitor do Alert Center.
- Atualizadas as quatro funções; o fonte `movidesk-direct-sync` foi incluído na árvore do repositório a partir da versão implantada 16 para permitir revisão e versionamento.

**Pré-requisito de implantação:** aplicar primeiro a migration e depois publicar as quatro funções com o helper compartilhado. Se as funções forem publicadas antes da migration, as chamadas serão bloqueadas por segurança. Não aplicar a migration nem publicar funções automaticamente.

**Estado:** apenas alterações na branch de preparação. Migration não aplicada; funções não implantadas; cron, secrets e dados inalterados. Nenhuma chamada real à Movidesk ou envio de e-mail foi executado. Os novos testes foram adicionados, mas ainda precisam ser executados em ambiente Node/Deno e no CI antes de retirar o rascunho do PR.


**Ampliação do escopo após a execução dos testes:** foi identificado que o painel de triagem manual também utiliza o mesmo leitor Movidesk. Ele foi incluído no limitador global; agora são **cinco consumidores** protegidos: Alert Center, triagem manual, sync incremental, backfill direto e conciliação de apontamentos.

A recuperação individual limitada foi preservada para o painel manual: no máximo três GETs individuais por execução, sempre com aquisição de slot no limitador global. Isso mantém a identificação de tickets 404 e a consulta do responsável atual, sem permitir rajadas ilimitadas. O orçamento máximo de uma leitura do Alert Center ou da triagem manual é de duas listagens e até três recuperações individuais, mas o teto global compartilhado de 8/60s prevalece.

Os harnesses de integração foram atualizados para injetar o leitor e simular o gate central sem chamadas externas. A execução CI inicial havia revelado 11 falhas de integração por dependências importadas não injetadas nos harnesses e expectativas antigas sobre recuperação individual; essas causas estão sendo corrigidas e serão reavaliadas no novo CI.


### Resultado de validação automatizada — 23/12/2026

No commit `445e53363832a6b60eae6531a3b287e26cba8465`:
- GitHub Actions `Alert center dry-run tests`: **185/185 testes aprovados**.
- `deno check supabase/functions/alert-center-email-dispatch/index.ts`: aprovado.
- `Validate deleted Movidesk actions`, incluindo type-check das funções afetadas: aprovado.
- `Validate pointed-hours source`: aprovado.
- `Validate Cloudflare public assets`: build aprovado.
- `Validar confirmações de leitura sem envio`: aprovado.
- Cloudflare Pages criou preview no projeto de homologação; não houve promoção para produção.
- O check separado `Workers Builds: central-auditoria` falhou antes de publicar qualquer versão porque o comando configurado `npx wrangler preview` exige um bloco `previews` ausente na configuração Wrangler. É uma pendência de configuração do preview Worker, não uma falha do teste do limitador. Não foi alterado o wrangler config nesta etapa.

O último ajuste no commit `445e533` faz o Alert Center usar a chave administrativa já resolvida pelo próprio handler ao chamar a RPC. O PR continua draft e a migration ainda não foi aplicada.
