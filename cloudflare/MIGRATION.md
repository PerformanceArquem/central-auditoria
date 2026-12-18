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
