ARQUEM — Central de Auditoria | Preview de homologação

O pacote estático publica a interface e o recurso local production-flow.js.
As rotas /api/* passam pelas Cloudflare Pages Functions.

Proteções:
- SUPABASE_URL é validada contra o projeto isolado de homologação autorizado.
- A chave pública Supabase é entregue somente ao cliente, como previsto pelo Supabase.
- A validação de sessão exige a conta Google corporativa autorizada.
- Rotas de API ainda não implementadas retornam JSON 503; não simulam dados.

Dependências para habilitar leitura/gravação de dados:
- Configurar SUPABASE_SERVICE_ROLE_KEY como Secret no ambiente Preview do Cloudflare Pages.
- Configurar MOVIDESK_TOKEN como Secret somente se a consulta Movidesk for liberada.
- Implementar e testar as rotas administrativas com autorização por perfil audit_users.
- Não copiar secrets de produção para Preview.

Nenhum envio de e-mail, publicação Apps Script, deploy de produção ou alteração de produção faz parte desta homologação.
