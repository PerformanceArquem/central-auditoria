# Cloudflare Pages — migração controlada

O Pages serve apenas os assets de `cloudflare-preview/`. O diretório raiz `functions/`
contém as primeiras duas rotas migradas, ainda sem secrets de produção:

- `GET /api/auth` — devolve apenas a configuração pública do Supabase.
- `POST /api/auth` — valida uma sessão no Supabase e exige a identidade Google
  verificada da conta autorizada, replicando a regra existente.
- `GET /api/public-config` — expõe somente URL e chave pública do Supabase,
  preservando os nomes esperados pelo frontend.

Rotas ainda não migradas não têm fallback para Vercel e não são encaminhadas
automaticamente a nenhum outro host. Não configurar redirects/proxy de backend.
Não publicar a aplicação principal ou apontar o domínio oficial nesta etapa.

## Configuração Pages

- Wrangler: `wrangler.toml` na raiz do repositório.
- Output: `cloudflare-preview/`.
- `_routes.json` invoca Functions somente em `/api/*`; os restantes pedidos
  de assets estáticos não passam pelas Functions.
- Compatibility date: `2026-12-08`. Node compatibility permanece disponível
  por padrão nessa data, mas estas duas Functions usam somente APIs Web nativas.
- As URLs de Preview são públicas por padrão. Ativar Access Policy para previews
  antes de partilhar o endereço.

## Secrets/Variables futuros

Configurar separadamente em Preview e Production, somente depois da revisão:

- `SUPABASE_URL` (variable)
- `SUPABASE_PUBLISHABLE_KEY` ou `SUPABASE_ANON_KEY` (variable pública)

Nunca adicionar `SUPABASE_SERVICE_ROLE_KEY`, `MOVIDESK_TOKEN`,
`ZENVIA_VOICE_ACCESS_TOKEN`, tokens Gmail ou chaves Gemini à configuração
da prévia estática. Segredos operacionais serão adicionados só quando a rota
correspondente estiver migrada e homologada.

Não inserir valores reais em arquivos `.dev.vars`, testes, commits ou mensagens.
