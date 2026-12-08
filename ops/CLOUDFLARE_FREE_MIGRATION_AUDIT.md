# Migração integral da Vercel para Cloudflare Workers Free

Status: preparação e testes locais somente. Nenhum projeto Cloudflare está conectado, nenhum secret foi configurado e nenhum domínio oficial foi alterado.

## Decisão de arquitetura

- **Cloudflare Pages Free:** pode hospedar a prévia visual estática isolada com dados sintéticos.
- **Cloudflare Workers + Static Assets:** arquitetura-alvo para substituir Vercel na aplicação integral, incluindo frontend e APIs.
- **Supabase:** permanece como banco, autenticação, Edge Functions e agendamentos atuais.
- **Vercel:** permanece intacta como contingência até paridade completa e autorização de corte.

A decisão de usar Workers para a migração integral, em vez de Pages Functions, é intencional: o Worker tem acesso às bindings de rate limiting e ao conjunto de recursos de runtime necessários. Workers Static Assets serve arquivos estáticos sem cobrar requisições de Worker para esses assets.

## Limites gratuitos confirmados na documentação oficial consultada em 08/12/2026

| Recurso Workers Free | Limite oficial | Controle interno |
|---|---:|---:|
| Invocações do Worker | 100.000 por dia, reiniciadas às 00:00 UTC | Planejar até 60.000/dia |
| CPU por invocação HTTP | 10 ms | Medir p95 abaixo de 8 ms antes de liberar cada rota |
| Subrequests externos | 50 por request | [limits] subrequests = 20 no wrangler.worker.toml |
| Conexões de saída simultâneas | 6 por request | Máximo interno de 4 |
| Memória | 128 MB | Payloads e agregações limitados |
| Workers por conta | 100 | Uma aplicação Worker principal |
| Arquivos estáticos por versão | 20.000 | Monitorar manifesto/build |

Requisições aos Static Assets são gratuitas e ilimitadas. Como `run_worker_first = ["/api/*"]`, somente chamadas API entram no Worker; arquivos HTML, JS e CSS são servidos diretamente pelos assets. Se a cota diária de Worker exceder, chamadas API recebem erro 429. Não habilitar plano pago nem billing por uso para contornar limites.

Documentação oficial:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Inventário de APIs atuais e estado da migração

| Rota | Estado | Observação |
|---|---|---|
| /api/auth | Implementada em Worker | GET config pública; POST valida token e identidade Google verificada autorizada |
| /api/public-config | Implementada em Worker | Entrega somente URL e chave pública Supabase |
| /api/movidesk | Implementada em Worker | GET somente leitura, allowlist de e-mail, limite 100/página, 1,5 MB, no máximo duas chamadas HTTP externas, sem retry |
| /api/ticket-manager | Pendente | Escritas e leituras Supabase via service_role; não portar sem ambiente Supabase de homologação isolado |
| /api/audit-ticket-lookup | Implementada em Worker (não publicada) | GET por ID; admin ativo; até 3 leituras sequenciais; 1 registro; payload máximo 1 MB; binding de rate limit obrigatório |
| /api/audit (inspection/forecast/production-flow) | Pendente | Subrotas restantes devem ser migradas uma a uma, com testes de leitura/escrita e CPU |
| /api/audit-direct-report-preview | Bloqueada até reprojeto | Até 20.000 linhas em páginas de 1.000; não portar como está |
| /api/audit-direct-comparisons | Bloqueada até reprojeto | Até 100.000 linhas por tabela, potencialmente excede orçamento de subrequests |
| /api/audit-production-metrics | Bloqueada até reprojeto | Pode ler 20.000 tickets e 20.000 apontamentos; janelas/agregados obrigatórios |
| /api/voice-reconciliation | Bloqueada até reprojeto | Paginação de Zenvia/Movidesk/ramais pode exceder orçamento |
| /api/estimar | Pendente/avaliar uso | Há chamada opcional ao Gemini; não ativar IA externa sem limite de consumo e autorização |
| /api/audit-report-source | Pendente/confirmar uso | Paginação limitada, mas precisa autorização e análise de uso real |
| /api/diagnostico-env | Não migrar | Diagnóstico sem autenticação visível; remover ou substituir por endpoint administrativo autenticado |
| /server/* | Não expor | A configuração atual retorna 404; preservar até análise específica |

As rotas em falta retornam 404 no Worker. Não há fallback silencioso para a Vercel.

## Regras de proteção de uso e custo

1. Arquivos estáticos não invocam o Worker.
2. `wrangler.worker.toml` impõe limite de 20 subrequests por invocação; o teto oficial Free é 50.
3. Não adicionar polling, Cron Triggers, fila ou sincronização no Worker. Continuar usando os agendamentos existentes no Supabase.
4. Limites de página, período e resposta são obrigatórios nas rotas.
5. Máximo de 4 conexões externas simultâneas.
6. Retry automático somente quando explicitamente provado seguro e sem efeitos colaterais; o proxy Movidesk não retenta.
7. Binding de Rate Limiting por usuário e rota é exigido para Movidesk. O contador é aproximado e separado por localidade, não constitui teto global. O teto diário do plano Free continua sendo a barreira rígida.
8. Não cachear respostas com dados pessoais ou chamadas autenticadas.
9. Monitorar invocações, CPU, subrequests, erros 1027/1102 e consumo Supabase. Pausar novas rotas quando o uso projetado atingir 60% do orçamento diário; rever a 75%; interromper rotas de alto consumo a 85%.
10. Nunca copiar service_role ou tokens para HTML/JS público, Git, logs ou prévia estática. Secrets são configurados por ambiente após aprovação.
11. Não criar KV, D1, R2, Durable Objects ou outro serviço cobrável/limitado sem análise específica e autorização.

## O que já foi preparado

- Prévia estática de balancetes em `cloudflare-preview/`, com dados exclusivamente fictícios.
- Worker de API em `workers/index.js`, com allowlist explícita para /api/auth, /api/public-config, /api/movidesk, /api/audit-forecast-variances e /api/audit-ticket-lookup.
- Rotas Cloudflare separadas em `workers/routes/`.
- Assets são entregues pelo binding `ASSETS`; só /api/* executa lógica Worker.
- `wrangler.worker.toml` configura Static Assets, `cpu_ms = 10` e teto de 20 subrequests por invocação.
- Os bindings `MOVIDESK_RATE_LIMIT`, `AUDIT_FORECAST_RATE_LIMIT` e `AUDIT_LOOKUP_RATE_LIMIT` estão deliberadamente não configurados até existir uma conta Cloudflare conectada e namespace IDs únicos validados. Sem os bindings, as rotas protegidas retornam 503.
- Testes sintéticos cobrem autenticação Google, allowlist de e-mail Movidesk, ACL admin ativo, consultas administrativas, rate limit, paginação, 429, payloads limitados, não exposição de tokens e roteamento. O último workflow completo antes da inclusão da rota de lookup passou com 41 testes; a nova suíte aguarda CI.
- Workflow local valida Pages estático e Worker separadamente, sem secrets.

## Pendências antes de publicar

1. Conectar conta Cloudflare ao repositório com permissões mínimas.
2. Habilitar proteção Cloudflare Access nas prévias antes de compartilhar URL.
3. Definir `MOVIDESK_RATE_LIMIT`, `AUDIT_FORECAST_RATE_LIMIT` e `AUDIT_LOOKUP_RATE_LIMIT` com namespace IDs inteiros distintos e únicos da conta; adotar inicialmente 250 consultas por usuário/60 segundos para Movidesk (cobre até 200 páginas por sincronização completa) e 10 consultas por IP/60 segundos para cada rota administrativa.
4. Configurar secrets apenas no ambiente Preview; nunca copiar variáveis de produção sem revisão.
5. Executar smoke test local com Wrangler e deploy preview de Worker somente depois de configurar secrets de homologação.
6. Migrar e validar cada endpoint restante com fixtures e ambiente isolado para gravações.
7. Medir CPU e subrequests sob dados sintéticos maiores e validar custo/uso.
8. Testar login, autorização por equipe, monitoria, relatórios, PDFs/Excel, integrações e fluxos de gestão.
9. Preparar rollback de DNS para a Vercel.
10. Somente após paridade completa, revisão de segurança e autorização explícita fazer cutover e posteriormente desligar Vercel.

## Busca administrativa individual de chamado

- Migrada para `workers/routes/audit-ticket-lookup.js`; leitura por ID exato, somente um registro e payload de até 1 MB.
- Preserva JWT e perfil `admin` ativo em `audit_users`.
- Exige o binding `AUDIT_LOOKUP_RATE_LIMIT`; sem binding, IP ou secrets, falha fechada.
- Até três chamadas externas sequenciais: auth, ACL e lookup; nenhum histórico amplo ou escrita.
- Testes do conjunto: 50 aprovados, zero falhas, incluindo dois smoke tests locais aprovados.

## Situação atual

- Nenhum projeto Cloudflare foi criado nem publicado.
- Nenhuma conta Cloudflare foi autenticada/conectada.
- Nenhuma secret foi copiada.
- Nenhuma chamada real ao Supabase, Movidesk ou Zenvia foi feita por estes testes.
- Nenhum SQL, deploy de Edge Function, e-mail ou cron foi executado.
- PR #250 continua aberto, em rascunho e sem merge.


### Busca administrativa individual de chamado
- Migrada para `workers/routes/audit-ticket-lookup.js`; lookup somente leitura por ID exato, no máximo 1 registro e payload de até 1 MB.
- Preserva a validação da sessão e o perfil `admin` ativo em `audit_users`.
- Exige o binding `AUDIT_LOOKUP_RATE_LIMIT`; sem o binding, IP ou credenciais, retorna 503 sem abrir o acesso.
- Faz no máximo três leituras externas sequenciais (auth, ACL e lookup); não escreve nem varre histórico.
- Testes específicos foram adicionados em `tests/cloudflare-ticket-lookup.test.mjs`; aguardam conclusão do workflow.
