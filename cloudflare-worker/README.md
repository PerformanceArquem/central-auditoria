# Central de Auditoria — Worker (fundação)

Implementação isolada do backend Cloudflare. O Worker ainda não é operacional para a Central completa.

## Estado

- `GET /health` informa `operational: false`.
- API administrativa limitada de identidades implementada, protegida por Cloudflare Access e D1.
- Demais rotas `/api/*` continuam HTTP 501.
- Nenhuma conexão com Supabase.
- Nenhum binding D1/R2 foi provisionado nesta etapa.
- A topologia real de Access ainda não foi validada.

## Testes

Na raiz do repositório:

```bash
node --test cloudflare-worker/tests/*.test.mjs
```

## Autenticação

`src/access-auth.js` exige contexto nativo `ctx.access`, audience configurada e identidade completa com `user_uuid`. O vínculo interno usa issuer + user_uuid; e-mail é apenas metadado. Não há fallback para `sub` nem correspondência por e-mail.

A autenticação depende de Access proteger diretamente a invocação do Worker. `ctx.access` não é propagado por Service Bindings e não fica disponível no Worker de usuário atrás do roteador de Static Assets. Até confirmar a topologia real, nenhuma rota deve ser considerada pronta para uso real.

Bindings/variáveis esperados:
- `DB`: binding D1.
- `ACCESS_TEAM_DOMAIN`: issuer/team domain.
- `ACCESS_AUD`: audience tag.

## Rotas administrativas de identidade

- `GET /api/admin/identities`: inventário, filtros opcionais `userId`, `status`, `limit`.
- `GET /api/admin/identities/events`: histórico, filtros `userId`, `limit`.
- `POST /api/admin/identities/:linkId/suspend`
- `POST /api/admin/identities/:linkId/reactivate`
- `POST /api/admin/identities/:linkId/revoke`

As operações POST recebem `targetUserId` e `reason`. O responsável e papel vêm exclusivamente do principal resolvido pelo backend. O corpo tem limite de 16 KiB. Todas as rotas exigem admin ativo e recusam auto-gestão.

**Vínculo inicial e substituição de identidade não estão expostos por HTTP.** Embora existam operações de domínio em `identity-admin.js`, não há fluxo de prova de posse para validar a identidade nova. Expor esses endpoints com um subject arbitrário permitiria associar a conta errada. O fluxo deverá exigir prova de posse/invitação e auditoria de bootstrap.

## Schema D1

`migrations/0001_identity_schema.sql` é proposta para D1 local/homologação. Não foi aplicada em banco remoto nem usada para importar usuários.

## Limites

Não publicar intencionalmente, provisionar D1/R2, configurar Access/secrets, importar dados, sincronizar Movidesk, enviar e-mails, fazer merge ou alterar produção nesta etapa.
