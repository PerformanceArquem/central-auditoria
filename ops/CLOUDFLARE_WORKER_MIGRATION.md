# Cloudflare: prévia estática e Worker de API separados

## Arquitetura de homologação

- Cloudflare Pages: somente prévia visual com dados sintéticos; nenhuma Pages Function/API.
- Cloudflare Workers Static Assets: arquitetura-alvo para servir os mesmos assets e executar as APIs em /api/*.
- O worker lê as páginas estáticas via binding ASSETS, mas o roteamento `run_worker_first = ["/api/*"]` deixa os assets fora da execução Worker e da cota dinâmica.
- Não existe fallback para a Vercel; rota API ainda não migrada retorna 404.

## Smoke test local sem secrets

Executar com Wrangler 4.36.0 ou mais recente:

```powershell
npx wrangler@4.36.0 dev --config wrangler.worker.toml --port 8788
```

A página raiz deve responder 200. Sem variáveis, /api/auth, /api/public-config e /api/movidesk devem responder 503, sem executar chamadas externas. Uma rota /api desconhecida responde 404.

## Secrets e variáveis necessários (não configurar em preview público)

- SUPABASE_URL
- SUPABASE_PUBLISHABLE_KEY ou SUPABASE_ANON_KEY (auth e Movidesk)
- SUPABASE_SERVICE_ROLE_KEY (somente rotas administrativas de leitura, e apenas no projeto Supabase de homologação isolado)
- MOVIDESK_TOKEN
- SUPABASE_ALLOWED_EMAILS
- Bindings MOVIDESK_RATE_LIMIT, AUDIT_FORECAST_RATE_LIMIT e AUDIT_LOOKUP_RATE_LIMIT

A rota Movidesk valida autenticação com Supabase, permite apenas e-mails previamente autorizados, exige o binding de Rate Limiting, faz no máximo uma leitura de usuário e uma página de dados externa por solicitação válida, nunca repete automaticamente a consulta e limita cada página a 100 registros / 1,5 MB.

A rota falha imediatamente com 503 se não houver configuração pública de Supabase, token Movidesk ou binding de rate limit. Ela não faz requests externos nesse estado.

### Binding de Rate Limiting

Rate Limiting API está disponível no runtime Workers e requer Wrangler 4.36.0+. O binding deve ser adicionado ao `wrangler.worker.toml` somente depois que a conta Cloudflare for conectada e o namespace ID (inteiro positivo, exclusivo da conta) for escolhido.

Limite inicial Movidesk: 250 consultas por usuário por 60 segundos, suficiente para uma sincronização completa limitada a 20.000 chamados (até 200 páginas de 100 registros, mais tentativas de expansão). As duas rotas administrativas ficam em 10 consultas por IP por 60 segundos. Os contadores são aproximados e separados por localidade; pode haver ultrapassagens breves enquanto contagens se propagam. Não é proteção rígida para cota global do Movidesk. Para um teto estrito em escala global, a Cloudflare orienta usar Durable Objects, mas esse componente não será adicionado ao plano inicial por custo/quota/complexidade.

O teto rígido de Workers Free é 100.000 chamadas diárias, 10 ms de CPU e 50 subrequests por invocação. O projeto configura 10 ms de CPU e 20 subrequests. Movidesk usa até duas chamadas HTTP externas por consulta válida; as duas rotas administrativas usam até três chamadas sequenciais, sempre somente leitura. Nenhuma delas cria sincronização ou cron no Worker. Configurar Fail Closed para requisições de Pages Functions é uma configuração do projeto Pages; no Worker, as rotas de API já são invocadas pelo Worker e não fazem fallback para assets.

## Migração da aplicação completa

No projeto Pages de homologação, somente a prévia estática é publicada. O código do Worker permanece na branch para revisão e testes locais; nenhum Worker operacional foi publicado. As rotas adicionais de auditoria, monitoria, reconciliação, ticket manager, relatórios e APIs de produção permanecem em auditoria e não são encaminhadas para a Vercel.

Não copiar chaves service-role, tokens Movidesk/Zenvia, Gemini ou Gmail para este projeto até que a rota correspondente seja migrada, tenha teste de autorização, limite de volume e um ambiente de homologação seguro.

A Vercel e o domínio oficial permanecem intactos até haver paridade funcional, proteção de limite validada, teste de acesso e plano de rollback aprovado.

## Proteção da prévia visual

### Cloudflare Access Policy

A Access Policy já está configurada para o padrão `*.central-auditoria-homologacao.pages.dev`, com autenticação One-time PIN e política Allow restrita a `performance@arquem.com.br`. A verificação anônima retornou `login_required`. A proteção deve ser validada novamente antes de compartilhar novos aliases. Não incluir secrets de produção na prévia.

Configuração de proteção de consultas Movidesk (depois de obter namespace ID inteiro exclusivo na conta):

```toml
[[ratelimits]]
name = "MOVIDESK_RATE_LIMIT"
namespace_id = "<ID_INTEIRO_UNICO_DA_CONTA>"

[ratelimits.simple]
limit = 250
period = 60
```

## Rota administrativa de auditoria de previsões

A rota `GET /api/audit-forecast-variances` foi migrada para `workers/routes/audit-forecast-variances.js` com as mesmas condições de autorização do handler anterior:

- JWT do usuário validado pelo Supabase.
- Perfil `admin` ativo conferido em `audit_users`.
- Rate limit obrigatório por IP Cloudflare no binding `AUDIT_FORECAST_RATE_LIMIT`; sem binding, a rota responde 503 antes de qualquer chamada externa.
- No máximo três chamadas HTTP externas e sequenciais por solicitação válida: autenticação, ACL e leitura dos snapshots.
- Consulta somente leitura à tabela `audit_forecast_variance_snapshots`, `limit=500`, campos estritamente permitidos, ordenação por maior variação e sem loop/paginação.
- Corpo de resposta Supabase limitado a 1 MB, textos delimitados e resposta `no-store`.
- Nenhuma escrita, sincronização, cron, atualização de tabela ou chamada à API Movidesk nesta rota.

A variável `SUPABASE_SERVICE_ROLE_KEY` é um secret de backend. Não a configurar com o valor de produção nesta fase; somente em um ambiente Supabase de homologação isolado e após a validação de segurança. As demais rotas ainda não migradas continuam respondendo 404.

### Namespaces de rate limit

O `wrangler.worker.toml` contém três bindings comentados e separados. Ao configurar o ambiente de Worker, escolher namespace IDs inteiros positivos, distintos e exclusivos para `MOVIDESK_RATE_LIMIT`, `AUDIT_FORECAST_RATE_LIMIT` e `AUDIT_LOOKUP_RATE_LIMIT`. O limite inicial é de 10 solicitações por IP por 60 segundos nas duas rotas administrativas. O contador é aproximado e não substitui o limite rígido diário de Workers Free.

## Rota administrativa de busca individual de chamado

A rota `GET /api/audit-ticket-lookup?id=...` foi migrada para `workers/routes/audit-ticket-lookup.js`:

- Aceita exatamente um ID numérico de até 12 dígitos; valores ausentes, duplicados ou inválidos retornam 400 sem chamadas externas.
- Exige JWT válido e perfil `admin` ativo em `audit_users`, mantendo a regra do handler anterior.
- Exige binding `AUDIT_LOOKUP_RATE_LIMIT` e cabeçalho de IP Cloudflare; sem proteção, retorna 503 antes de consultar Supabase.
- Faz no máximo três chamadas externas sequenciais: auth, ACL e lookup por `ticket_id` com `limit=1`.
- Resposta Supabase limitada a 1 MB. A resposta ao frontend mantém o contrato `{found, ticket:{id,subject,client,status}}` ou `{found:false,id}`.
- Somente leitura; não grava, altera, sincroniza ou busca histórico amplo.

A chave `SUPABASE_SERVICE_ROLE_KEY` não foi configurada. Não utilizar o projeto Supabase de produção como sandbox para esta rota administrativa.

A interface Movidesk não repete automaticamente uma página após HTTP 429. Ela interrompe a sincronização e deixa o mecanismo normal de nova tentativa/ação do usuário decidir quando retomar, para não gerar seis novas chamadas sobre a mesma página.
