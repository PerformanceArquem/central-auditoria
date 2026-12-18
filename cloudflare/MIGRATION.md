# Migração da Central de Auditoria para Cloudflare

## Objetivo e limites

Esta branch isola a migração da hospedagem para Cloudflare Workers + Workers Static Assets. O repositório GitHub continua sendo a fonte do código. O projeto Supabase existente continua sendo a única base de dados e autenticação.

A Vercel deixa de ser dependência de execução. Ela será consultada apenas como referência de configuração e preservada para eventual retorno. Não criar proxy permanente Cloudflare -> Vercel, não transferir tráfego de produção nesta fase e não alterar DNS/domínios.

## Arquitetura pretendida

```text
Navegador
   |
   v
Cloudflare Worker + Static Assets
   |             |               |
   |             |               +--> APIs externas autorizadas (Movidesk / Zenvia)
   |             |
   |             +--> Supabase existente (Auth + REST/Postgres)
   |
   +--> arquivos estáticos da aplicação

GitHub --> fonte versionada e implantação da homologação
Vercel --> referência histórica / contingência, sem dependência em runtime
Supabase Edge Functions + Cron --> continuam responsáveis pelos e-mails
```

**Não é necessário um túnel de rede entre Vercel e Cloudflare.** A comunicação correta é: Cloudflare recebe a aplicação versionada pelo GitHub e acessa diretamente o Supabase e as APIs externas usando variáveis e segredos próprios. A Vercel não deve ficar no caminho das requisições, pois isso manteria a dependência que estamos retirando.

## Recursos encontrados (leitura, sem alteração de produção)

- Repositório: `PerformanceArquem/central-auditoria`.
- Branch-base: `feat/relatorios-layout-executivo-keila`.
- Projeto Vercel: `central-auditoria`, vinculado ao mesmo repositório GitHub.
- Worker de homologação existente: `central-auditoria-homologacao`.
- O binding `SUPABASE_URL` do Worker aponta para o projeto Supabase existente `dvaaicqajlppuigeyejr`; o projeto está ativo.
- O Worker já possui bindings para `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MOVIDESK_TOKEN`, `ZENVIA_ACCESS_TOKEN` e `ASSETS`.
- A chave de serviço do Supabase permanece como segredo no Worker; nenhum valor secreto é registrado neste repositório.

## Rotas da interface identificadas

A leitura de `index.html` encontrou chamadas para:

- `/api/public-config`
- `/api/auth`
- `/api/ticket-manager`
- `/api/movidesk`
- `/api/audit-ticket-lookup`
- `/api/audit-forecast-variances`
- `/api/audit-direct-comparisons`
- `/api/audit-production-metrics`

Essas rotas estão mapeadas no Worker de homologação atual. O código publicado também contém rotas auxiliares para controle de e-mail e reconciliação de voz. A existência do mapeamento ainda não substitui os testes de comportamento e autorização.

## Pontos pendentes de compatibilidade

- O Worker atual tem um fallback HTTP 501 para rotas não migradas.
- Há handlers da Vercel que usam a interface Node `req/res`; precisam de adaptador para Fetch API ou implementação nativa em Workers.
- `api/audit-production-flow.js` importa um módulo CommonJS (`lib/production-flow.cjs`); requer conversão/teste específico antes de publicar essa rota no Worker.
- `api/auth.js` e `api/_session.js` usam CommonJS; a autenticação já foi portada no Worker, mas deve ser comparada com as regras da versão do repositório.
- Algumas variáveis da Vercel são próprias de integrações antigas/preview ou de conexão direta Postgres. Não copiar indiscriminadamente. Mapear apenas variáveis realmente usadas pelo código e confirmar a equivalência de cada uma.
- O endpoint de reconciliação de voz continua explicitamente desabilitado no Worker atual; não habilitar sem homologar escopo, credenciais e regras.

## Proteções obrigatórias

1. Não criar, restaurar, migrar ou alterar schema/dados do Supabase.
2. Não alterar Edge Functions, cron jobs, Apps Script ou configuração de disparo de e-mails.
3. Não realizar envios reais durante testes de hospedagem.
4. Não alterar domínio, DNS, tráfego de produção ou projeto Vercel nesta fase.
5. Não gravar chaves, tokens, senhas ou strings de conexão no Git.
6. Testar autenticação, perfis, consultas, gravações previstas, Movidesk, relatórios, monitoria e arquivos antes de qualquer corte.
7. Manter rollback para a hospedagem anterior até aprovação final.

## Estado

- [x] Branch isolada criada: `migration/cloudflare-workers-homologation`.
- [x] Inventário inicial GitHub / Vercel / Cloudflare / Supabase (somente leitura).
- [x] Confirmar que Cloudflare Workers Builds já tinha conexão com o repositório GitHub; a conexão foi mantida e o Worker de homologação passou a observar esta branch isolada.
- [x] Corrigir a configuração de assets na branch: o arquivo antigo usava `assets.directory = "."`; a nova configuração publica somente `dist/`, contendo o HTML da aplicação.
- [x] Configurar `keep_vars = true` para preservar variáveis configuradas no painel; segredos existentes permanecem preservados pelo Wrangler.
- [x] Criar script de build mínimo e validar localmente a geração exclusiva de `dist/index.html` e a sintaxe TOML.
- [x] Confirmação de que o Worker de homologação aponta para o Supabase existente.
- [x] Capturar o Worker implantado como snapshot versionado em `cloudflare/worker.baseline.mjs` (bundle gerado; ainda não é a fonte modular definitiva).
- [x] Smoke test da interface: a página inicial respondeu e apresentou o título esperado.
- [x] Smoke test de configuração pública: `/api/public-config` respondeu com a URL do projeto Supabase existente e chave publicável configurada; nenhum valor de chave foi registrado.
- [x] Teste negativo de segurança: seis rotas protegidas (`ticket-manager`, `audit-ticket-lookup`, `audit-forecast-variances`, `audit-direct-comparisons`, `audit-production-metrics` e `movidesk`) rejeitaram chamadas sem sessão com HTTP 401, sem retornar dados.
- [ ] Comparar a lógica de autenticação do bundle com a versão-fonte e criar testes autenticados em homologação.
- [ ] Completar/adaptar handlers auxiliares ainda não roteados (incluindo rastreabilidade de Produção e prévia direta), conforme uso confirmado.
- [ ] Validar bindings e segredos necessários, sem expor valores.
- [ ] Executar testes funcionais de homologação sem envio de e-mail.
- [ ] Acompanhar o build Cloudflare iniciado para esta branch (build UUID `829086c8-892c-4937-a31a-15770121be25`); confirmar resultado e validar novamente interface/APIs após publicação.
- [ ] Validar domínio e plano de rollback antes de qualquer mudança de tráfego.


## Inventário seguro de variáveis (somente nomes)

A comparação de nomes de variáveis do ambiente de produção Vercel com os bindings do Worker foi feita sem solicitar descriptografia nem exibir valores.

- O Worker já tem `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY`; a URL foi conferida contra o projeto Supabase existente.
- O Worker também tem `MOVIDESK_TOKEN` e `ZENVIA_ACCESS_TOKEN`.
- `SUPABASE_ANON_KEY` não está como binding separado, mas a configuração pública do Worker usa a chave publicável já existente.
- `SUPABASE_ALLOWED_EMAILS` existe na Vercel; o bundle atual do Worker usa uma regra explícita de conta autorizada. Essa diferença deve ser reconciliada com o código-fonte antes de trocar o mecanismo.
- `ZENVIA_URA_SCOPE_CONFIRMED` existe na Vercel, mas não está no Worker. A reconciliação de voz permanece explicitamente desabilitada no bundle; não copiar o sinalizador como atalho para habilitá-la.
- As variáveis `POSTGRES_*` são credenciais de integração/ligação direta, e não são necessárias para o fluxo REST atual da aplicação. Não copiá-las nem criar um segundo banco.
- `AUDIT_ACCESS_KEY` e chaves de IA são usadas por handler auxiliar de estimativa, que não está entre as rotas chamadas pelo HTML atual. Não publicar nem habilitar esse handler sem validar necessidade e controles.
- A lista de variáveis da Vercel contém configurações de Preview associadas a branches antigas; não tratá-las como configuração de produção nem copiá-las em lote. O Worker já mantém os bindings necessários para as rotas atuais, então nenhum valor secreto precisou ser extraído da Vercel nesta fase.

Os testes HTTP 401 são intencionais: demonstram que as rotas protegidas não entregam dados sem autenticação. A autenticação real, perfis administrativos e operações de gravação ainda exigem homologação com uma sessão válida; nenhum token foi solicitado ou exposto.
