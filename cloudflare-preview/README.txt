ARQUEM — Central de Auditoria | Preview de homologação

O pacote estático publica a interface e o recurso local production-flow.js.
As rotas /api/* passam pelas Cloudflare Pages Functions.

Proteções:
- SUPABASE_URL é validada contra o projeto isolado de homologação autorizado.
- A chave pública Supabase é entregue somente ao cliente, como previsto pelo Supabase.
- A validação de sessão exige a conta Google corporativa autorizada.
- A API Ticket Manager exige SUPABASE_SERVICE_ROLE_KEY no ambiente Preview; sem o secret, responde 503 antes de consultar o banco.
- Rotas administrativas ainda não implementadas retornam JSON 503; não simulam dados.
- Monitoria permanece desativada nesta etapa e responde 503.

Ações disponíveis na API Ticket Manager:
- GET ?action=loadTickets
- GET ?action=changes&since=<data ISO>
- GET ?action=loadState
- POST ?action=upsertTickets (até 5 chamados por lote)
- POST ?action=saveState (somente configurações md_* permitidas)

Dependências:
- Configurar SUPABASE_SERVICE_ROLE_KEY como Secret exclusivamente no ambiente Preview do Cloudflare Pages para habilitar as operações do Ticket Manager.
- Configurar MOVIDESK_TOKEN como Secret somente se a consulta Movidesk for liberada.
- Não copiar secrets de produção para Preview.

Nenhum envio de e-mail, publicação Apps Script, deploy de produção ou alteração de produção faz parte desta homologação.
