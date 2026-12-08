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


## Proteção da API Movidesk antes de ativar a rota

A primeira rota migrada `/api/movidesk` exige o binding `MOVIDESK_RATE_LIMIT` e responde 503 se ele não estiver configurado. Ela não abre o acesso por padrão.

Ao conectar a conta e escolher um `namespace_id` inteiro ainda não utilizado na conta Cloudflare, adicionar ao Wrangler:

```toml
[[ratelimits]]
name = "MOVIDESK_RATE_LIMIT"
namespace_id = "<INTEGER_UNICO_DA_CONTA>"

[ratelimits.simple]
limit = 2
period = 60
```

Usar Wrangler 4.36.0 ou superior. O limite inicial recomendado é 2 consultas por minuto por usuário autenticado. O contador do Rate Limiting API é aproximado e segmentado por localidade; não é garantia de um teto global. O limite rígido de 100.000 chamadas Workers/Pages Functions por dia continua a ser aplicado pelo plano Free.

Em Settings > Runtime, escolher **Fail closed** quando o orçamento diário de Pages Functions for esgotado. Isso evita tratar uma rota de API como se fosse asset estático quando a cota terminar.

A rota faz no máximo duas chamadas HTTP externas por consulta válida: validação da sessão no Supabase e uma página de leitura no Movidesk. Não retenta automaticamente. O resultado é limitado a 100 registros e 1,5 MB. A rota só deve ser ativada quando os secrets/vars específicos de **Preview** estiverem configurados; nunca copiar automaticamente as variáveis de Production.
