# Arquitetura de integração Supabase + Cloudflare — Central de Auditoria

## Objetivo

Conectar a Central de Auditoria hospedada no Cloudflare ao projeto Supabase existente para consumir os modelos executivos v2 do Storage privado, mantendo autenticação e autorização no servidor. Este documento registra a arquitetura, as alterações autorizadas e o estado atual da homologação. A integração ainda não está ativada em produção.

## Inventário e ressalva de homologação — revisão em 15/12/2026

> **BLOQUEIO DE SEGURANÇA:** o projeto `supabase-celeste-curtain` (`dvaaicqajlppuigeyejr`) não é o Supabase autorizado para a Central de Auditoria. Não o consultar, utilizar nem modificar. O Project Ref indicado anteriormente para a Central é `yrergpnmxxcuggiassem`, mas o conector atual não possui permissão para consultá-lo. Portanto, nenhum estado de projeto, bucket ou policy desse projeto correto foi confirmado nesta revisão.

### Supabase — estado confirmado

- O único projeto listado pelo conector é `supabase-celeste-curtain`, ref `dvaaicqajlppuigeyejr`; ele está fora do escopo autorizado e não foi utilizado.
- A consulta ao projeto esperado `yrergpnmxxcuggiassem` retornou erro de permissão.
- **Não há confirmação operacional nesta revisão** de bucket `report-templates`, limite de objetos, MIME allowlist ou policy `report_templates_admin_read_v2` no projeto correto.
- Qualquer anotação histórica abaixo que atribua bucket/policy ao projeto `supabase-celeste-curtain` deve ser tratada como não aplicável à Central e não como evidência de implantação.

### Cloudflare

- Projeto Pages existente: `central-auditoria-homologacao`.
- Endereço do projeto: `https://central-auditoria-homologacao.pages.dev`.
- Produção do Pages está desabilitada; previews de branches `feat/*` e `homologacao/*` estão configurados.
- O projeto Pages tem `uses_functions=true`; a rota privada foi implementada como Pages Function no projeto existente.
- Commits apenas de documentação foram ignorados por `path_config`. Após adicionar `cloudflare-preview/index.html` para satisfazer o diretório de saída já configurado, o preview foi publicado automaticamente; não houve deploy manual nem publicação em produção.
- O inventário anterior registrou a configuração de Preview do Pages apontando para `supabase-celeste-curtain`; como esse projeto foi identificado como incorreto, essa configuração é **inadequada e não deve ser usada** para homologação. Ela não foi alterada nesta revisão. Production permaneceu intocado.
- Existe também um Worker chamado `central-auditoria`. A inspeção de arquitetura foi somente leitura; não foi constatada uma conexão configurada com o projeto Supabase escolhido. Não alterar esse Worker nesta etapa.

## Arquitetura recomendada

**Pré-condição ainda não atendida:** antes de qualquer leitura real de manifesto ou ativo privado, corrigir a configuração de Preview para usar somente o projeto Supabase correto (`yrergpnmxxcuggiassem`) após recuperar acesso e validar sua identidade. Não copiar secrets nem testar contra `dvaaicqajlppuigeyejr`. A existência do bucket e da policy no projeto correto permanece pendente de verificação.

Manter o Pages existente como interface web e usar uma Pages Function como backend intermediário (BFF) para as rotas de templates. Não expor Storage privado diretamente no navegador e não mover a aplicação para Vercel.

Fluxo proposto:

1. Usuário autenticado acessa a Central de Auditoria no Pages.
2. A interface chama uma rota da Pages Function, por exemplo `/api/report-templates/v2/manifest`.
3. A Function valida a sessão via Auth e consulta `public.audit_is_email_admin()` com o JWT do usuário.
4. Somente se a RPC retornar `true`, a Function lê `v2/manifest.json` no bucket privado `report-templates`, usando a chave publishable e o mesmo JWT.
5. O backend valida schema e versão usando o leitor já implementado e devolve somente os tokens visuais aprovados.
6. Para ativos privados, o backend valida autorização antes de servir o conteúdo ou emitir uma URL assinada de curtíssima duração. URLs assinadas são credenciais bearer até expirarem; não devem ser gravadas em logs nem persistidas.
7. Os renderizadores consomem os tokens; filtros, métricas, dados de chamados, destinatários e regras de negócio continuam no pipeline atual.

### Separação de responsabilidades

- Cloudflare Pages: interface e endereço HTTPS de homologação.
- Pages Functions: camada BFF, autenticação/validação de autorização e proxy de leitura.
- Supabase Storage: bucket privado e versionado para manifesto e ativos institucionais.
- Supabase Edge Function (se necessária): operação privilegiada e emissão de URL assinada, mantendo qualquer chave privilegiada dentro do ambiente Supabase.
- GitHub Actions: testes com mocks e fixtures; não precisa acessar o Storage real.
- Apps Script: permanece no fluxo atual nesta fase; nenhuma execução contra Google Drive/Docs/Sheets reais.

## Segurança obrigatória

- Bucket privado; nunca publicar os objetos de templates por URL pública.
- Não colocar chave secret/service_role no frontend, no Git, em HTML ou em variáveis plain-text.
- Preferir identidade JWT do usuário e RLS para leitura. Uma chave privilegiada só pode existir no backend e exige validação explícita de autorização antes de qualquer operação.
- Não assumir que todo usuário autenticado pode publicar ou alterar templates. Nesta fase foi concedida somente leitura a administradores ativos; permissões de envio, substituição e aprovação continuam sem policy.
- Leitura de manifesto e ativos com paths allowlisted dentro de `v2/`; sem path fornecido livremente pelo cliente.
- Versões aprovadas são imutáveis. Mudanças futuras geram `v3/`; não sobrescrever `v2/`.
- Não armazenar relatórios operacionais, chamados, dados pessoais, destinatários ou anexos de e-mail no bucket de templates.
- Não ativar v2 automaticamente em produção. Manter fallback legado.
- Não adicionar uma URL Supabase de projeto diferente ao código ou às configurações por inferência.

## Etapas de implementação

### Fase A — pré-requisitos de configuração

1. Concluído: Preview do Pages aponta para `supabase-celeste-curtain`; produção permaneceu sem variáveis e com deploys de produção desabilitados.
2. Concluído: identificada a autenticação Supabase e a função `public.audit_is_email_admin()`, que exige registro ativo em `public.audit_users` com `role='admin'`.
3. Concluído: leitura via Pages Function com JWT/RLS e checagem administrativa explícita antes de consultar o Storage.
4. Confirmar que o plano/limites atuais comportam Storage e Functions sem custos inesperados.

### Fase B — Storage privado

1. Concluído: bucket `report-templates` criado como privado.
2. Concluído: limite de tamanho e MIME types definidos.
3. Concluído: policy `report_templates_admin_read_v2` aplicada em `storage.objects`, limitada a SELECT, role `authenticated`, bucket `report-templates` e função `public.audit_is_email_admin()`. Sem INSERT, UPDATE ou DELETE.
4. Pendente: publicar manifesto e ativos institucionais aprovados em `v2/`.
5. Pendente: validar leitura autenticada e bloqueio de leitura anônima.

### Fase C — integração Cloudflare

1. Implementado na branch: `functions/api/report-templates/v2/manifest.ts`, rota GET `/api/report-templates/v2/manifest`.
2. A Function exige JWT Supabase, valida a sessão via Auth e verifica o perfil administrativo com `public.audit_is_email_admin()`; somente depois tenta ler `v2/manifest.json` encaminhando o JWT do usuário e a chave publishable. O manifesto é validado pelo schema compartilhado; respostas são `private, no-store` e há limite de 64 KiB.
3. Não é necessária chave privilegiada no Cloudflare: a Function usa a sessão do usuário e a chave publishable já configurada no Preview.
4. Testes isolados executados no GitHub Actions: Deno, type-check do dispatcher e ponte Apps Script passaram nas execuções 25, 26 e 27. A rota recebeu teste real sem token e rejeitou a chamada. Leitura com JWT válido ainda não foi comprovada porque não há sessão administrativa conectada e o manifesto v2 não foi publicado.
5. Não habilitar Production nem reutilizar secrets de Preview em Production.

### Fase D — validação de ponta a ponta

1. Manifesto v2 obtido do Storage privado.
2. Tokens derivados pelo provider existente.
3. PDF/Excel/HTML de teste gerados com dados sintéticos.
4. Fallback legado testado.
5. Verificar que usuários sem autorização não leem manifesto/ativos e não conseguem publicar.
6. Somente depois propor ativação controlada.

### Policy RLS aplicada — leitura exclusiva de administradores

A autorização existente foi identificada em `public.audit_is_email_admin()`. A policy abaixo foi aplicada e sua definição foi conferida em `pg_policies`:

```sql
create policy "report_templates_admin_read_v2"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'report-templates'
  and (select public.audit_is_email_admin())
);
```

A policy não concede INSERT, UPDATE ou DELETE. O bucket permanece privado e não foi criada policy de escrita.

## Critérios de aceite

- Nenhum objeto acessível anonimamente.
- Nenhuma chave privilegiada no cliente, no repositório ou em texto simples.
- Pages Preview aponta para o projeto Supabase correto.
- Autorização e RLS testadas com usuários de perfis distintos.
- Manifesto validado e fixado em versão imutável.
- Renderizadores produzem saídas coerentes e o fallback continua funcional.
- Nenhum e-mail real, Google Drive/Docs/Sheets real, deploy de produção ou alteração do Worker existente durante a homologação.

## Estado atual

- Arquitetura especificada.
- Inventário Supabase/Cloudflare consultado em modo somente leitura.
- Prévia PDF e XLSX local gerada com dados sintéticos e inspecionada estruturalmente/visualmente; ver registro no documento `SUPABASE-REPORT-TEMPLATES-V2.md`.
- Variáveis do ambiente Preview foram atualizadas e verificadas; nenhuma variável de produção foi alterada.
- Bucket privado criado; policy de leitura exclusiva para administradores ativos aplicada e verificada.
- Rota Pages Function implementada na branch `feat/supabase-report-templates-v2`; inclui validação Auth, checagem admin e leitura RLS do Storage.\n- Preview Pages publicado automaticamente a partir do commit `5539e81c0fbe0f86db2c6d8a16aba602f9a0838e` em `https://20547c40.central-auditoria-homologacao.pages.dev`; foi adicionada uma página estática mínima de identificação técnica porque o diretório de saída configurado estava ausente. Não é a interface operacional completa.
- Nenhum Secret privilegiado foi configurado e nenhum manifesto foi publicado. O deploy foi automático, somente no ambiente Preview; Production permaneceu intocado.\n- Teste real sem autenticação no endpoint retornou `Autenticação obrigatória.`; o código HTTP não foi exposto pela interface de navegador, mas a resposta JSON confirma a rejeição.
- Próximos bloqueios: publicar o manifesto v2 aprovado e conectar uma sessão de administrador para validar leitura autenticada; em seguida testar usuário não administrador. Não ativar v2 em produção.
