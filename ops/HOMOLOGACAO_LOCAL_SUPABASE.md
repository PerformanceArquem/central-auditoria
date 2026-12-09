# Homologação local do Supabase — plano seguro

## Objetivo

Preparar um ambiente local e descartável para validar a aplicação sem conectar a homologação ao projeto Supabase de Produção.

## Limites obrigatórios

- Projeto de Produção: `yrergpnmxxcuggiassem`.
- Não executar `db push`, `migration up`, `functions deploy`, `secrets set`, `config push` ou qualquer comando com `--remote` apontando para Produção.
- Não copiar dados de tickets, colaboradores, usuários, gravações, tokens ou credenciais.
- Usar somente dados sintéticos no ambiente local.
- Não ativar cron, sincronização Movidesk, disparo de e-mails ou integrações reais.
- Não alterar configurações da Vercel.

## Diagnóstico somente leitura realizado em 2026-12-09

No schema `public` do projeto de Produção foram identificados:

- 7 tabelas;
- 5 funções (4 rotinas RPC da aplicação e 1 função associada a event trigger);
- 10 índices;
- 37 constraints;
- 0 políticas RLS explícitas;
- 7 event triggers (incluindo componentes gerenciados pelo Supabase).

As 7 tabelas estão com RLS habilitado e sem policies explícitas. A função `rls_auto_enable()` e os event triggers não são recriados nesta base local: são deliberadamente omitidos para não replicar automações DDL/event triggers sem revisão específica.

O histórico de migrações do banco contém duas entradas relacionadas ao checkpoint incremental. O repositório contém migrações históricas, mas não havia `supabase/config.toml` nem uma migração-base que reconstruísse integralmente o schema atual.

## Preparação realizada na branch de homologação

- Adicionado `supabase/config.toml` com portas locais e Auth local.
- Adicionada a migração `supabase/migrations/20261209093000_homologacao_local_schema.sql`.
- A migração recria as 7 tabelas, constraints, índices, RLS e 4 funções RPC observadas.
- Nenhuma linha de dados, usuário real, chave, segredo, agendamento ou integração foi copiada.
- A migração não foi aplicada à Produção e ainda não foi executada localmente.

**Atenção:** a migração foi montada a partir de consultas de catálogo somente leitura. Como o workspace não dispõe de Docker nem Supabase CLI, ainda não foi possível validar sua execução em um Postgres/Supabase local. Trate-a como candidata para revisão e teste, não como schema homologado.

## Próximas etapas

1. Executar a validação estática do SQL e revisar os privilégios e dependências.
2. Inicializar o Supabase CLI localmente com Docker.
3. Aplicar a migração somente no stack local e corrigir eventuais incompatibilidades.
4. Adicionar dados fictícios mínimos e testar a aplicação.
5. Só depois avaliar a adaptação do backend para a prévia Cloudflare.

## Comandos locais

Depois de instalar Docker e Supabase CLI:

```bash
supabase start
supabase status
```

O diretório já contém `supabase/config.toml`; portanto, não é necessário executar `supabase init` novamente. Não executar `supabase link`, `db push` ou comandos com `--remote` nesta etapa. Sem `--remote`, comandos compatíveis com ambiente local usam o stack local por padrão.

## Estado atual

A prévia Cloudflare continua sendo apenas uma página estática. O ambiente Supabase local ainda não foi iniciado. Nenhuma alteração foi feita no banco de Produção durante esta etapa.
