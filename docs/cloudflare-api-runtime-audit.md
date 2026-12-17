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
