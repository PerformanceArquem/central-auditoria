# Homologação local — Central de Auditoria

Este modo serve para validar o fluxo básico do Ticket Manager com o Supabase local. Ele não é um deploy, não usa a Vercel hospedada e não altera a configuração do Cloudflare Pages.

## Pré-requisitos

- Docker Desktop em execução.
- Supabase local iniciado na pasta irmã central-auditoria-supabase-local.
- Node.js instalado.
- Esta branch de homologação clonada em central-auditoria-homologacao.

## Preparar credenciais locais

Abra PowerShell na raiz do repositório e execute:

```powershell
.\local-dev\configure.ps1
.\local-dev\create-test-user.ps1
```

O primeiro comando consulta as chaves somente do stack local pelo Supabase CLI e grava as variáveis necessárias em .env.local. As chaves não são exibidas no terminal. O segundo cria uma conta fictícia no Auth local: homologacao@arquem.test. Escolha uma senha exclusiva para esse ambiente.

O arquivo .env.local é ignorado pelo Git. Nunca o envie ao repositório.

## Iniciar a aplicação local

Na raiz do repositório:

```powershell
node .\local-dev\server.mjs
```

Abra http://127.0.0.1:3000 e entre com a conta fictícia criada acima.

O servidor:
- escuta somente em 127.0.0.1;
- recusa qualquer URL Supabase que não seja http://127.0.0.1:54321;
- serve os arquivos da interface sem expor .env.local, api/, supabase/ ou .git/;
- habilita somente /api/public-config, /api/auth local e o handler /api/ticket-manager;
- valida o token no Auth local e aceita exclusivamente homologacao@arquem.test;
- bloqueia os demais endpoints, incluindo Movidesk, Zenvia, IA, e-mail e integrações externas.

A verificação local de sessão usa uma conta fictícia e não reproduz o login Google de Produção. Nenhum código de autenticação de Produção foi relaxado.

## Escopo conhecido

O banco local nesta etapa contém as 7 tabelas da migração-base. Os testes iniciais de Ticket Manager cobrem leitura e gravação em tm_tickets e tm_state. Outros módulos (monitoria, relatórios, conciliação e gravação) dependem de tabelas/migrações adicionais e permanecem indisponíveis até revisão e habilitação seletiva.

## Parar

Use Ctrl+C para encerrar o servidor local. Para parar o Supabase local, execute na pasta central-auditoria-supabase-local:

```powershell
npx --yes supabase@latest stop
```

Isso não apaga o volume de dados. Não execute supabase link, db push --remote, deploy de Edge Functions ou comandos de sincronização na Produção.
