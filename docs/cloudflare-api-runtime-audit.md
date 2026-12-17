# Auditoria de compatibilidade Cloudflare — Central de Auditoria

## Objetivo

Preparar a migração das rotas de API da Central para Cloudflare Workers sem alterar o Worker de produção, o projeto Supabase, os usuários, os agendamentos ou o fluxo de e-mail.

## Evidências verificadas em `main`

- `api/public-config.js` usa o formato de handler da Vercel (`(req, res)`), lê `process.env.SUPABASE_URL` e `process.env.SUPABASE_ANON_KEY`, e devolve JSON.
- `api/auth.js` usa CommonJS (`require('./_session.js')`), o contrato `req/res` e delega a verificação de acesso a `verifyAccess`.
- `api/_session.js` também usa CommonJS e `process.env`. A autorização é restrita ao e-mail `performance@arquem.com.br`, exige sessão Bearer validada em `/auth/v1/user`, identidade Google verificada e conta não anônima.
- A configuração observada no Worker ativo serve os assets diretamente (`serve_directly: true`) e não executa o backend de funções da Vercel.
- Não há `wrangler.toml` nem `wrangler.jsonc` na raiz de `main`.

## Conclusão técnica

A incompatibilidade não se resolve apenas criando uma rota para `/api/public-config`: as funções existentes seguem o runtime Vercel/Node (`req/res`, `process.env`, CommonJS). Cloudflare Workers usa o contrato Fetch (`Request`/`Response`) e bindings de ambiente. A migração deve inventariar e adaptar todas as rotas chamadas pela interface antes de mudar o roteamento de produção.

## Plano seguro de implementação

1. Inventariar os arquivos em `api/` e todas as chamadas `fetch('/api/...')` na interface; mapear métodos, payloads, respostas e dependências.
2. Implementar um adaptador Worker para as rotas efetivamente usadas, com `env` bindings e respostas JSON padronizadas. Não usar `process.env`, `Buffer` ou `req/res` no runtime Worker.
3. Portar a verificação de sessão para Fetch API mantendo exatamente a política atual: e-mail permitido, identidade Google verificada, usuário não anônimo, token validado pelo Supabase.
4. Configurar os assets via binding de assets e roteamento explícito: `/api/*` para Worker; demais caminhos para assets/SPA.
5. Adicionar testes automatizados para método não permitido, configuração ausente, sessão ausente/expirada, usuário não autorizado, falha do Supabase e fallback de assets.
6. Executar testes em ambiente de homologação isolado. Não copiar segredos para Git, não usar chave service-role no cliente e não enviar e-mails.
7. Só propor promoção para produção após aprovação dos testes e revisão do diff.

## Restrições de segurança

- Não alterar o Worker de produção nesta etapa.
- Não alterar configurações de produção da Vercel.
- Não modificar banco, usuários, políticas, agendamentos ou destinatários.
- Não disparar e-mails reais.
- Usar apenas a chave pública do Supabase na configuração pública; qualquer segredo de servidor deve ser binding secreto e nunca retornar ao browser.
- Preservar a regra de que chamados excluídos não podem ser pontuados.

## Estado desta branch

Esta branch registra a auditoria e o plano de migração. Ainda não contém a implementação runtime; a lista completa de rotas e contratos precisa ser levantada antes de codificar o roteador para evitar regressões funcionais.


## Inventário confirmado no código de `main`

### Rotas encontradas em `api/`

- `/api/auth` e `/api/public-config`: sessão e configuração pública Supabase.
- `/api/audit`: roteador para inspeção, consulta, previsão e fluxo de Produção em `server/*.mjs`.
- `/api/audit-direct-comparisons`: consulta agregada de `audit_direct_*`, exige `SUPABASE_SERVICE_ROLE_KEY` e ACL `audit_users.role=admin`.
- `/api/audit-production-metrics`: métricas de Produção e triagem; importa `lib/zenvia-voice.js` e `lib/intelligence-triage.js`; exige service role e ACL de administrador.
- `/api/audit-direct-report-preview`: prévia somente leitura; exige service role e token autenticado.
- `/api/audit-report-source`: leitura de tickets e apontamentos do backend existente; depende de variáveis de ambiente.
- `/api/ticket-manager`: sincronização/estado e quatro handlers de monitoria; usa service role e anon key, além de importar `lib/monitoria-*-handler.js`.
- `/api/movidesk`: consulta Movidesk; depende de `MOVIDESK_TOKEN`, Supabase anon key e lista `SUPABASE_ALLOWED_EMAILS`.
- `/api/voice-reconciliation`: reconciliação de voz; depende de credenciais Zenvia, Movidesk e Supabase service role.
- `/api/estimar`: estimativa assistida; usa segredo de acesso, chave Gemini opcional e módulo `node:crypto`.
- `/api/diagnostico-env`: diagnóstico de presença de variáveis; não deve ser exposto publicamente sem autenticação e revisão do propósito.

### Chamadas da interface principal confirmadas em `index.html`

- `/api/audit-ticket-lookup`
- `/api/audit-forecast-variances`
- `/api/audit-direct-comparisons`
- `/api/public-config`
- `/api/audit-production-metrics` (incluindo modos de triagem e Zenvia)
- `/api/voice-reconciliation`

As rotas de auditoria também são carregadas pelo roteador `/api/audit?route=...`; chamadas adicionais podem estar em scripts separados e ainda precisam ser rastreadas.

### Riscos de migração identificados

1. Não é seguro converter todas as funções com um adaptador mecânico: há rotas que usam Node APIs (`Buffer`, `node:crypto`), módulos ESM/CJS mistos, handlers importados de `lib/` e operações de escrita no Ticket Manager.
2. Várias rotas usam service role. A migração precisa manter a validação de sessão e a autorização administrativa antes de qualquer leitura privilegiada; nunca expor a chave no browser nem aceitar apenas a existência de um Bearer token.
3. `ticket-manager` inclui persistência e sincronização; deve ser migrado e testado separadamente das rotas estritamente de leitura.
4. Zenvia, Movidesk e Gemini exigem bindings secretos independentes. Não replicar credenciais em arquivos versionados.
5. `/api/diagnostico-env` não deve ser publicada no Worker sem decisão explícita sobre necessidade e autenticação.

## Sequenciamento revisado

- Fase A: fechar inventário de chamadas em todos os scripts e imports transitivos de `lib/` e `server/`.
- Fase B: construir um Worker de homologação isolado com apenas `/api/public-config` e `/api/auth`, usando bindings de teste e validação de contrato.
- Fase C: portar rotas somente leitura, agrupadas por domínio e com ACL testada.
- Fase D: portar integrações externas e rotas de escrita/sincronização em etapas próprias.
- Fase E: teste ponta a ponta de login, consultas, auditoria, monitoria, relatórios e regra de exclusão de chamados; sem disparo de e-mail.
- A promoção para produção exige aprovação separada e plano de rollback.

**Importante:** a branch continua sendo somente homologação/documentação. Nenhuma API foi adaptada ou implantada por este levantamento.
