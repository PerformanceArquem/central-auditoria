# Migração da Central de Auditoria para Cloudflare

## Objetivo e arquitetura

Esta branch isola a migração da hospedagem para Cloudflare Workers + Workers Static Assets. GitHub continua como fonte do código; o projeto Supabase existente continua como única base de dados e autenticação.

Não é necessário um túnel de rede entre Vercel e Cloudflare. O fluxo correto é GitHub → Cloudflare (build e deploy), Cloudflare → Supabase (Auth e REST) e Cloudflare → APIs externas autorizadas. A Vercel deixa de ser dependência de runtime e permanece preservada como alternativa futura.

## Recursos confirmados

- Repositório: `PerformanceArquem/central-auditoria`.
- Branch de migração: `migration/cloudflare-workers-homologation`.
- Branch-base: `feat/relatorios-layout-executivo-keila`.
- Worker de homologação: `central-auditoria-homologacao`.
- Cloudflare Workers Builds já tinha integração com o repositório GitHub. A integração foi mantida e agora acompanha a branch isolada.
- URL de homologação: https://central-auditoria-homologacao.performance-6d5.workers.dev/
- O binding `SUPABASE_URL` aponta para o projeto Supabase existente `dvaaicqajlppuigeyejr`, confirmado ativo. Nenhum banco foi criado ou migrado.
- Bindings existentes preservados: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MOVIDESK_TOKEN`, `ZENVIA_ACCESS_TOKEN` e `ASSETS`. Valores secretos não foram copiados para o Git.

## Adaptações implementadas

1. Capturado o Worker que já estava publicado e versionado em `cloudflare/worker.baseline.mjs`, como baseline gerado.
2. Criado `wrangler.homologation.toml` para o Worker de homologação, com `keep_vars = true`, compatibilidade Node/process.env e binding de assets.
3. Corrigido o diretório público: a configuração antiga usava `assets.directory = "."`; agora o Worker publica somente `dist/`.
4. Criado `scripts/build-cloudflare.mjs`, que copia somente `index.html` e `production-flow.js` para `dist/`.
5. Adaptada a rota `/api/audit-production-flow` para o runtime Fetch API por meio de uma ponte compatível com handlers Node `req/res`. O handler existente e o módulo CommonJS `lib/production-flow.cjs` são empacotados pelo Wrangler.
6. Mantidos os handlers Cloudflare já existentes para as rotas principais da aplicação.

## Rotas da aplicação

O HTML principal chama:

- `/api/public-config`
- `/api/auth`
- `/api/ticket-manager`
- `/api/movidesk`
- `/api/audit-ticket-lookup`
- `/api/audit-forecast-variances`
- `/api/audit-direct-comparisons`
- `/api/audit-production-metrics`

O script complementar `production-flow.js`, também publicado em `dist/`, chama `/api/audit-production-flow`. Essa rota já foi adicionada ao Worker.

O Worker mantém fallback HTTP 501 para handlers auxiliares ainda não migrados e que não foram identificados como dependências da interface atual, como prévia direta de produtividade, fonte auxiliar de relatórios e estimativa por IA. Devem ser migrados apenas se a auditoria de uso confirmar que continuam necessários.

## Resultado do primeiro deploy isolado

- Build Cloudflare: sucesso.
- Build UUID: `8f48b644-cacb-4d7e-8e97-2f969ad2ca18`.
- Commit implantado: `c2f40b89f3283217048cb75cc10a38f7e0116722`.
- Versão publicada: `1ff341d8-f890-4fc6-ad22-6b272c5c207d`.
- O build executou o script de assets, encontrou exatamente dois arquivos em `dist/` e concluiu o deploy.
- A configuração manteve os bindings e segredos existentes do Worker.

## Testes executados após o deploy

- Página inicial: carregou com o título esperado.
- `production-flow.js`: servido pelo Worker.
- `/api/public-config`: respondeu com a URL do mesmo projeto Supabase e chave publicável configurada; nenhum valor da chave foi registrado.
- `/api/audit-production-flow`: deixou de responder 501 e passou a rejeitar requisição sem sessão com HTTP 401, confirmando que o adaptador está ativo e a proteção de autenticação é aplicada.
- As rotas protegidas principais (`ticket-manager`, `audit-ticket-lookup`, `audit-forecast-variances`, `audit-direct-comparisons`, `audit-production-metrics` e `movidesk`) também responderam HTTP 401 sem sessão, sem retornar dados.
- Caminhos de arquivos do repositório, como `/README.md`, retornaram o fallback da aplicação; o conteúdo do arquivo não foi servido como asset público.

HTTP 401 é o resultado esperado para chamadas sem sessão. A autenticação real, perfil administrativo e leitura de dados protegidos ainda precisam de teste com sessão válida; nenhuma credencial foi solicitada ou exposta.

## Inventário seguro de variáveis (somente nomes)

A comparação com a Vercel foi feita sem descriptografar nem exibir valores.

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já estão configuradas no Worker; a URL foi confirmada no projeto Supabase existente.
- `MOVIDESK_TOKEN` e `ZENVIA_ACCESS_TOKEN` também já estão configuradas.
- `SUPABASE_ANON_KEY` não está como binding separado, mas a chave publicável está configurada e é a preferida pelo código do Worker.
- `SUPABASE_ALLOWED_EMAILS` existe na Vercel, mas a regra de acesso do Worker corresponde ao e-mail permitido em `api/_session.js`; não foi necessário copiar essa variável.
- `ZENVIA_URA_SCOPE_CONFIRMED` não está no Worker. A reconciliação de voz continua desabilitada; não habilitar apenas copiando o sinalizador.
- Variáveis `POSTGRES_*` são de integração/conexão direta e não são necessárias para o fluxo REST atual. Não copiar nem criar banco adicional.
- `AUDIT_ACCESS_KEY` e chaves de IA pertencem a handler auxiliar não chamado pela interface atual; não foram migradas.
- Variáveis de Preview de branches antigas não foram copiadas em lote.

## Proteções mantidas

1. Nenhuma tabela, schema, dado, projeto ou configuração do Supabase foi alterado.
2. Nenhuma Edge Function, cron job, Apps Script ou configuração de disparo de e-mails foi alterada.
3. Nenhum e-mail real foi enviado durante os testes.
4. Nenhum domínio, DNS, tráfego de produção ou configuração da Vercel foi alterado.
5. Nenhuma chave, token, senha ou string de conexão foi gravada no Git.
6. A homologação continua em URL `workers.dev`, separada da produção.

## Próximas etapas

- Testar login real e autorização administrativa sem alterar dados de produção.
- Executar testes funcionais de consulta, monitoria, Movidesk e relatórios usando sessão válida.
- Revisar se os handlers auxiliares não roteados ainda são usados por algum fluxo externo.
- Validar o comportamento dos e-mails sem disparo real; Supabase Edge Functions e cron permanecem como estão.
- Preparar domínio, corte gradual e rollback somente após os testes e aprovação final.

## Segunda rodada de validação — consultas, monitoria e relatórios

Data: 17/12/2026.

### Consultas e proteção das rotas

- A página principal carrega na URL de homologação e exibe os módulos de relatórios, qualidade do Suporte e Auditoria da Produção.
- A rota real de alertas de monitoria é `/api/ticket-manager?monitoria=reviews&kind=alerts`; não é uma rota independente `/api/monitoria`. A rota está ligada ao Worker e respondeu HTTP 401 sem sessão, como esperado.
- As rotas principais de consulta (`ticket-manager`, `audit-ticket-lookup`, `audit-forecast-variances`, `audit-direct-comparisons`, `audit-production-metrics`, `audit-production-flow` e `movidesk`) responderam HTTP 401 sem sessão. Isso confirma a aplicação do bloqueio de autenticação, mas não comprova leitura autenticada nem retorno de dados.
- A rota `/api/voice-reconciliation` respondeu HTTP 400 sem os parâmetros de operação; não foi executada uma reconciliação.

### Relatórios

- A interface de prévia executiva usa diretamente a Edge Function existente `audit-email-dispatch`, ação `director_preview`; não depende das rotas auxiliares `/api/audit-report-source` ou `/api/audit-direct-report-preview`.
- O código da ação `director_preview` retorna `preview: true` e monta os dados/HTML de prévia; não chama a rotina de envio. A função também exige administrador autenticado para essa ação.
- A consulta de qualidade do Suporte usa a ação `support_quality_metrics` da mesma Edge Function e também exige administrador autenticado.
- Foi identificado um ponto pendente preexistente: a interface chama a ação `support_peak_activity` para os gráficos de picos e intervalos, mas essa ação não consta na lista de ações aceitas pelo código atual de `audit-email-dispatch`. Sem corrigir a Edge Function, esse comparativo tende a retornar “Ação desconhecida”. A Edge Function foi mantida intacta conforme a restrição da migração.
- O teste funcional de prévia com dados reais não foi concluído porque requer sessão administrativa válida. Nenhum login, token ou credencial foi solicitado.

### Resultado e limites

- Confirmado: publicação Cloudflare, carregamento da interface, configuração pública apontando para o mesmo projeto Supabase e bloqueio de acesso sem sessão nas rotas protegidas.
- Parcial: presença e roteamento do endpoint de alertas de monitoria; código e fluxo de prévia executiva; código da consulta de qualidade do Suporte.
- Pendente: leitura autenticada de notas/alertas de monitoria, execução de consultas reais, cálculo de indicadores, prévia executiva com dados, teste de PDF/Excel sem envio e validação do fluxo completo.
- Não houve envio de e-mails, escrita em tabelas, alteração de Edge Functions/cron, alteração de DNS/domínio, mudança na Vercel ou mudança de dados/schema do Supabase.

A migração continua em homologação. Não considerar a troca de produção liberada até que os testes autenticados e os pontos pendentes sejam resolvidos e aprovados.

## Validação direta por GitHub + Supabase (17/12/2026)

A validação complementar foi feita diretamente pelos conectores GitHub e Supabase, sem depender do navegador assistido e sem credenciais do usuário.

### Saúde e estrutura do Supabase

- Projeto `dvaaicqajlppuigeyejr`: `ACTIVE_HEALTHY`, PostgreSQL 17.11, região `us-east-1`.
- O Worker continua apontando para este mesmo projeto.
- As tabelas de monitoria existem com as colunas esperadas pelo código do Worker: `audit_monitoria_reviews` e `audit_monitoria_alerts`; a relação de revisão usada na consulta está disponível no schema.
- Leitura agregada da base: 27 avaliações de monitoria (19 aprovadas e 8 provisórias), distribuídas entre 17/11, 02/12, 03/12, 10/12, 15/12 e 16/12/2026. Há 3 alertas em estado `routing_pending`.
- `audit_support_quality_ratings` tem 0 avaliações manuais registradas; isso não significa ausência de avaliações automáticas, pois o painel também lê pesquisas de satisfação do Movidesk.
- Dados sincronizados: `audit_reporting_tickets` contém 6.387 registros e `audit_reporting_appointments` 14.362; os registros mais recentes dessas tabelas foram sincronizados em 17/12/2026 22:20 UTC.
- Tabelas diretas: `audit_direct_tickets` contém 6.388 registros e `audit_direct_appointments` 14.363, com sincronização também em 17/12/2026 22:20 UTC.

### Relatórios preparados

- `audit_email_prepared_reports` contém 258 prévias em estado `ready`: 201 diárias e 57 semanais.
- Prévia diária mais recente: período até 16/12/2026, preparada em 17/12/2026 11:45 UTC.
- Prévia semanal mais recente: período até 13/12/2026, preparada em 14/12/2026 11:49 UTC.
- Esses registros comprovam preparação histórica no Supabase, não a execução de uma prévia nova a partir da origem Cloudflare.

### Edge Function oficial de relatórios

- A função `audit-email-dispatch` está ativa no projeto, versão 189, com `verify_jwt=false`; o próprio código exige autorização administrativa para ações como `director_preview` e `support_quality_metrics`, e segredo de cron para ações de disparo/preparação agendada.
- O código atualmente implantado foi lido diretamente do Supabase, e não presumido a partir da cópia do GitHub.
- A ação `support_peak_activity` não existe na versão implantada 189, embora a interface solicite essa ação. É uma incompatibilidade confirmada entre a interface e a Edge Function existente.
- A Edge Function usa CORS com origens oficiais Vercel/DDNS e origens extras de `REPORT_ALLOWED_ORIGINS`. Não foi possível confirmar o valor efetivo dessa variável sem expor segredos; portanto, a origem `workers.dev` ainda precisa de validação CORS no navegador ou inclusão controlada na allowlist.
- A versão 189 não foi alterada. Nenhuma Edge Function foi implantada ou atualizada nesta rodada.

### Testes HTTP da homologação

- A página inicial respondeu e apresentou os módulos de relatórios, qualidade do Suporte, monitoria e Auditoria da Produção.
- `/api/public-config` confirmou a URL do mesmo projeto Supabase.
- `/api/ticket-manager?monitoria=reviews&kind=alerts`, `/api/audit-production-flow` e `/api/audit-production-metrics` responderam HTTP 401 sem sessão. O bloqueio é esperado, mas não substitui o teste autenticado.

### Conclusão desta rodada

A conexão Cloudflare → Supabase está apontando ao projeto correto, o banco está saudável e contém dados recentes para monitoria, relatórios e Produção. A estrutura e a disponibilidade dos dados foram verificadas por consultas somente leitura.

Ainda não foi possível executar as consultas administrativas reais pelo Worker, porque elas exigem uma sessão autenticada que não foi disponibilizada — e não será solicitada senha ou token. Também permanece pendente a validação CORS da origem workers.dev e a incompatibilidade `support_peak_activity`.

Nenhum registro foi inserido, atualizado ou excluído; nenhum e-mail foi enviado; nenhuma Edge Function, cron, DNS, domínio ou configuração da Vercel foi alterada.


## Correções da rodada — 17/12/2026

### Edge Function de relatórios — versão 190

- Incluída a origem da homologação Cloudflare `https://central-auditoria-homologacao.performance-6d5.workers.dev` na allowlist CORS da função `audit-email-dispatch`. A autorização administrativa e a autenticação existente permanecem obrigatórias; CORS não concede acesso.
- Implementada a ação `support_peak_activity`, que faltava no roteamento e provocava “Ação desconhecida”.
- Limite confirmado da fonte: `audit_direct_appointments.appointment_date` é do tipo `date`, sem colunas de horário inicial/final. A ação calcula o comparativo real por dia da semana, mas retorna picos por hora e intervalos como indisponíveis, sem inventar horários.
- Removidas as exigências de gerador PDF/XLSX para o relatório de rastreabilidade da Produção. O envio usa somente texto/HTML no corpo da mensagem, seguindo a política HTML-only já aplicada ao envio geral.
- A Edge Function foi implantada como versão 190, mantendo `verify_jwt=false` e os controles internos de administrador/cron. Nenhum e-mail foi enviado.

### Interface da homologação

- Ocultadas as opções de exportação Excel da prévia executiva e do relatório de impacto.
- Removida a seção administrativa de validação de anexos PDF/Excel e o botão de verificação correspondente.
- Atualizados os textos para deixar explícito que o relatório será apresentado no corpo do e-mail, sem anexos.
- Ajustada a descrição do painel de picos para não prometer horários/intervalos que a base não armazena.

### Validação e pendências

- A implantação da Edge Function foi aceita pelo Supabase e a versão 190 está ativa.
- A alteração do HTML foi commitada nesta branch; aguardar o build automático do Cloudflare e confirmar a nova versão do Worker.
- Ainda falta executar a chamada autenticada de `support_peak_activity`, `support_quality_metrics`, alertas de monitoria e prévia executiva. A função exige sessão administrativa válida; não será contornada nem será solicitada senha/token.
- CORS foi corrigido na allowlist do código, mas o preflight real do navegador ainda precisa ser observado na homologação.
- Nenhum schema/dado do banco foi alterado; nenhuma rotina de cron foi alterada; nenhum e-mail real foi enviado; Vercel, domínio e DNS de produção permanecem intactos.


## Fechamento da rodada de correções — 18/12/2026

### Edge Function e origem Cloudflare

- A função `audit-email-dispatch` está ativa na versão **195**.
- CORS contém a origem exata do Worker de homologação. A allowlist não altera autenticação: as ações administrativas continuam exigindo usuário ativo com perfil admin, e ações de cron continuam exigindo o segredo de cron.
- A ação `support_peak_activity` está registrada no roteamento administrativo e usa apenas datas e minutos reais da tabela `audit_direct_appointments`.
- Foram removidos do fluxo oficial os gates `REPORT_ATTACHMENTS_ENABLED`, `attachment_probe`, `requireKeilaGeneratorReady` e os caminhos opcionais `createFiles`. As prévias Voz/Chat e comparativos retornam HTML/texto, sem arquivos.
- O envio continua usando o corpo texto/HTML já existente no Gmail Apps Script; nenhuma mensagem foi enviada nesta correção.
- A versão implantada mantém `verify_jwt=false` com autenticação administrativa interna e segredo de cron nos caminhos correspondentes.

### Fonte sincronizada no GitHub

- A fonte atualmente implantada e seus módulos auxiliares foram sincronizados para `supabase/functions/audit-email-dispatch/` e `supabase/functions/_shared/` nesta branch, incluindo os módulos de cobrança, relatórios, política de entrega e confirmação de leitura.
- O arquivo `index.ts` no GitHub contém a versão com a ação de picos, CORS da homologação e política sem anexos.

### Cloudflare e interface

- O commit da interface `b14659d5b3499d47438bc082cc19e6856ab34956` concluiu build e deploy com sucesso.
- Versão Cloudflare resultante: `f12872ad-0613-4c76-9678-41f4c2bf41f6`.
- A sincronização posterior dos módulos Supabase gerou um novo build automático, inicialmente em fila; confirmar sua conclusão antes de encerrar a rodada.
- A prévia executiva não exibe exportação Excel; o painel de anexos PDF/Excel foi removido; os textos da interface informam conteúdo no corpo do e-mail.
- O painel de horários informa corretamente que a base atual não possui início/fim dos apontamentos. A comparação por dia da semana permanece disponível; picos por hora e intervalos não são calculáveis com o schema atual.

### Verificações somente leitura

- 983 apontamentos do Suporte nos últimos 30 dias, em tabela com data e duração, sem horários.
- Distribuição real por dia da semana: segunda 201; terça 174; quarta 256; quinta 209; sexta 143 apontamentos.
- Monitoria: 27 avaliações e 3 alertas, todos ainda em `routing_pending`.
- Pré-vias históricas prontas: 201 diárias (último período até 16/12/2026) e 57 semanais (último período até 13/12/2026). Não foi criada uma prévia nova nesta rodada.

### Pendências para a próxima validação

- Confirmar o último build automático do Worker e validar a página servida após o deploy.
- Observar um preflight CORS real originado do navegador da homologação.
- Executar com sessão administrativa legítima as leituras de monitoria, alertas, qualidade do Suporte e a prévia executiva. Não usar service role para simular a sessão de um usuário nem contornar as verificações internas.
- Validar o HTML da prévia executiva atualizada sem enviar e-mail real.

Nenhuma tabela ou registro de negócio foi alterado; consultas SQL foram somente leitura. Nenhum e-mail real foi enviado. Cron, domínio/DNS de produção e projeto Vercel permaneceram intactos.


### Ajuste final do status de entrega — 18/12/2026

- Edge Function `audit-email-dispatch` atualizada para a versão **196**. O diagnóstico de integridade agora informa que os relatórios são entregues somente no corpo do e-mail e que os anexos estão desativados.
- A interface deixou de rotular esse diagnóstico como “anexos pendentes”.
- O commit de interface `18ca443d91a9ec0c1443cc04d5559d5e94898cba` acionou novo build automático. Há builds intermediários em execução/fila por conta da sincronização sequencial dos módulos; o Worker já tinha uma versão anterior da interface corrigida implantada com sucesso. Confirmar o build mais recente antes de encerrar a homologação.


### Resultado do build posterior à sincronização

- Build `c77fd32f-683a-4a6d-8470-98aaca1e26bf`: **success**.
- Versão Cloudflare implantada: `eb193ae0-3301-4ca3-a190-58f13e8e593c`, na URL de homologação.
- Esse build inclui a interface HTML-only da prévia executiva e os textos que explicam a ausência de horários na fonte. O ajuste final do texto de status foi commitado em `18ca443d91a9ec0c1443cc04d5559d5e94898cba`; o respectivo build automático ficou em fila no momento desta verificação.

- O gatilho de build do Worker foi ajustado para ignorar `supabase/**`, pois as Edge Functions são implantadas diretamente no Supabase e não alteram o bundle Cloudflare. Os caminhos do app/Worker continuam acionando build.

- Build final da interface `51745c71-5aba-4171-89ea-a9c34610449f`: **success**. Versão ativa mais recente do Worker: `e5473e3e-39e2-493a-9060-950e514af2aa` (100% do tráfego da homologação), publicada em 18/12/2026 00:42 UTC. O build já inclui o ajuste final do status sem anexos.
