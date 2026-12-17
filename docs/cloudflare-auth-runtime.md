# Runtime Cloudflare — homologação isolada

## Escopo desta etapa
Implementa apenas `GET /api/public-config` e `GET/POST /api/auth` no contrato Fetch API do Workers. A política de acesso foi portada sem flexibilização: e-mail permitido `performance@arquem.com.br`, sessão Bearer validada no Supabase, identidade Google verificada, e-mail confirmado e conta não anônima.

## Isolamento
- Worker: `central-auditoria-homologacao` (não é o Worker de produção).
- Assets servidos pelo binding `ASSETS`.
- `/api/*` sempre passa pelo Worker; rotas ainda não migradas respondem HTTP 501 e não são servidas como arquivos estáticos.
- Não há deploy automático configurado neste arquivo nem credenciais versionadas.

## Configuração necessária no ambiente Cloudflare de homologação
Definir como vars/bindings do Worker:
- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_PUBLISHABLE_KEY`: chave pública publishable; alternativamente `SUPABASE_ANON_KEY` legada.

Não cadastrar service-role, token Movidesk, Zenvia ou Gemini nesta etapa.

## Testes
Executar com Node.js:
`node --test tests/cloudflare-auth-runtime.test.mjs`

Cobertura: contratos JSON existentes, configuração ausente/inválida, método não permitido, ausência de Bearer e bloqueio explícito de rotas ainda não migradas.

## Limites
Esta etapa não migra APIs administrativas, monitoria, Movidesk, Zenvia, relatórios ou sincronização. Não altera banco, políticas, usuários, cron ou envio de e-mail. Não implanta nem promove Worker.

## Conteúdo estático e proteção do repositório
A pasta raiz permanece como diretório de assets por preservar os caminhos relativos usados pela interface. O arquivo `.assetsignore` aplica uma lista de exclusão explícita para diretórios operacionais e de backend: `.github`, `api`, `alert-center`, `apps-script`, `cloudflare`, `config`, `docs`, `ops`, `scripts`, `server`, `supabase` e `tests`, além de arquivos de configuração, SQL e documentação. Em `lib/`, somente cinco módulos locais de análise usados pela interface são reincluídos explicitamente (`ticket-manager-insights`, `ticket-inspection`, `preventive-risk-radar`, `sector-traceability` e `live-management-dashboard`); os demais continuam excluídos. Um teste de contrato verifica a presença dessas exclusões.

## Limitação funcional conhecida
A interface também chama APIs além de autenticação, incluindo `/api/movidesk`, `/api/audit-ticket-lookup`, `/api/audit-forecast-variances`, `/api/audit-direct-comparisons`, `/api/ticket-manager`, `/api/audit-production-metrics` e `/api/voice-reconciliation`. Neste runtime, essas rotas respondem HTTP 501 intencionalmente. Portanto, o deploy desta etapa serve para validar a entrega segura dos assets e o fluxo de login; não representa homologação funcional completa do Ticket Manager.