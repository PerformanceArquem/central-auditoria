# Prévia visual no Cloudflare Pages (sem produção)

Esta pasta é o único diretório que deve ser publicado pelo projeto Cloudflare Pages.
Ela contém uma página estática e dados inteiramente fictícios para comparar o visual
dos balancetes de Inteligência e Suporte.

## Configuração do projeto

- Nome sugerido: `central-auditoria-homologacao`
- Repositório: `PerformanceArquem/central-auditoria`
- Framework preset: `None`
- Build command: deixar vazio
- Build output directory: `cloudflare-preview`
- Production branch: `main` (apenas como referência de configuração)
- Automatic production branch deployments: **desativar**
- Preview branches: **Custom branches**, permitir somente `homologacao/*`

Depois da conexão Git, a branch de homologação gera uma URL de preview separada,
sem alterar o domínio oficial da Central de Auditoria.

## Proteção obrigatória antes de compartilhar

Em Settings > General, habilitar **Access policy** para proteger os deployments
de preview com Cloudflare Access. As URLs de preview são públicas por padrão.

Não compartilhar a URL antes de confirmar a proteção. O Access Policy de previews
não protege automaticamente o domínio-base `*.pages.dev`; por isso, mantenha
os deployments automáticos de produção desativados e não atribua domínio próprio.

## Isolamento

- A página não importa SDKs nem bibliotecas de terceiros.
- Não contém chamadas fetch, XHR, WebSocket ou conexões a APIs.
- O cabeçalho CSP define `connect-src 'none'`.
- Não usa Supabase, Movidesk, Zenvia, Gmail, secrets ou dados reais.
- O botão de impressão usa somente a função local do navegador.
- Todos os nomes, chamados, setores e minutos são exemplos fictícios.

Este diretório não hospeda a aplicação operacional completa nem substitui a Vercel.
É um preview visual de homologação, deliberadamente sem backend.
