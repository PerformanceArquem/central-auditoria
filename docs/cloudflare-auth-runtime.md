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
