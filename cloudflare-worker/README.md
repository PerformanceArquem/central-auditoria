# Central de Auditoria — Worker (fundação)

Este diretório inicia a implementação isolada do backend Cloudflare.

## Estado atual

- Worker mínimo com endpoint de saúde.
- Respostas JSON com cabeçalhos de segurança básicos.
- Rotas `/api/*` permanecem desabilitadas e respondem HTTP 501.
- Nenhuma conexão com Supabase.
- Nenhum binding D1 configurado.
- Nenhuma autenticação simulada ou bypass de Cloudflare Access.

**Este scaffold não é um backend operacional e não deve ser publicado.**

## Testes

Na raiz do repositório:

```bash
node --test cloudflare-worker/tests/*.test.mjs
```

## Autenticação e identidade

`src/access-auth.js` exige contexto nativo `ctx.access`, audience configurada e identidade completa com `user_uuid`. O vínculo interno usa issuer + user_uuid; e-mail é apenas metadado. Não há fallback para `sub` nem correspondência por e-mail.

A autenticação depende de Access proteger diretamente a invocação do Worker. `ctx.access` não é propagado por Service Bindings e não fica disponível no Worker de usuário atrás do roteador de Static Assets. A topologia real ainda precisa ser confirmada.

Bindings/variáveis futuros:
- `DB`: binding D1.
- `ACCESS_TEAM_DOMAIN`: issuer/team domain.
- `ACCESS_AUD`: audience tag.

## Gestão administrativa de identidade

`src/identity-admin.js` contém operações de domínio ainda não conectadas a rotas HTTP:

- `linkIdentity`: vincula uma identidade a um usuário interno já existente e ativo; não cria usuário nem concede papel.
- `suspendIdentity`, `reactivateIdentity`, `revokeIdentity`: transições condicionais de estado.
- `replaceIdentity`: revoga o vínculo ativo anterior e cria o novo em um único D1 batch.
- `listIdentityEvents`: consulta auditável, admin-only, limite máximo 100.

Todas as mutações exigem principal admin obtido no backend, impedem auto-gestão, exigem justificativa para transições e registram evento de auditoria no mesmo batch. Nenhuma operação aceita papel/role do cliente. O primeiro vínculo administrativo requer bootstrap externo, formalmente autorizado e auditado; não há bootstrap automático.

## Schema

A migration `migrations/0001_identity_schema.sql` é apenas proposta para D1 local/homologação. Não foi aplicada em banco remoto nem usada para importar usuários.

## Limites

Não publicar, provisionar D1/R2, configurar Access/secrets, importar dados, sincronizar Movidesk, enviar e-mails ou alterar produção como parte desta fundação.
