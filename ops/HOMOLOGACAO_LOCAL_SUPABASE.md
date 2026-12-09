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
- 5 funções;
- 10 índices;
- 37 constraints;
- 0 políticas RLS explícitas;
- 7 event triggers (incluindo componentes gerenciados pelo Supabase).

O histórico de migrações do banco contém duas entradas relacionadas ao checkpoint incremental. O repositório contém 9 arquivos em `supabase/migrations`, mas não contém `supabase/config.toml` nem uma migração-base que reconstrua integralmente o schema atual.

**Conclusão:** não é seguro executar as migrações existentes em sequência em um banco vazio e presumir que isso recria a Produção. Primeiro é necessário preparar e revisar uma migração-base somente de estrutura, sem dados, separando objetos gerenciados pelo Supabase dos objetos próprios da aplicação.

## Próximas etapas

1. Extrair apenas a definição do schema necessário (tabelas, colunas, defaults, constraints, índices, funções e privilégios), sem linhas de dados.
2. Revisar o SQL gerado e remover credenciais, segredos, agendamentos e integrações externas.
3. Criar uma migração-base local e adicionar dados fictícios mínimos.
4. Inicializar Supabase CLI localmente com Docker; os comandos devem operar no stack local por padrão.
5. Validar a aplicação contra o ambiente local antes de publicar qualquer recurso adicional na prévia Cloudflare.

## Comandos locais — somente depois da revisão do schema

```bash
supabase init
supabase start
supabase status
```

Esses comandos inicializam e iniciam o stack local. Não executar `supabase link` nem adicionar `--remote` durante esta etapa.

## Estado atual

A prévia Cloudflare continua sendo apenas uma página estática. O ambiente Supabase local ainda não foi iniciado: o workspace de execução usado nesta etapa não dispõe do Supabase CLI nem do Docker. Nenhuma alteração foi feita no banco de Produção durante esta inspeção.
