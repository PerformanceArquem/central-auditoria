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

## Contrato de autenticação preparado

O módulo `src/access-auth.js` usa o contexto nativo `ctx.access` do Worker, exige audiência configurada e resolve o `sub` do usuário em um vínculo interno.

Bindings/variáveis esperados futuramente:

- `DB`: binding D1.
- `ACCESS_TEAM_DOMAIN`: emissor/team domain Cloudflare Access.
- `ACCESS_AUD`: audience tag da aplicação Access.

Tabelas esperadas pelo resolvedor:

- `identity_links(issuer, subject, audit_user_id, status)`
- `audit_users(user_id, role, is_active)`

O módulo falha fechado se Access, audiência, subject, D1 ou vínculo não estiverem disponíveis. Não aceita user ID, role ou actor ID fornecidos pelo navegador.

**Importante:** `ctx.access` só está disponível quando Access autentica a invocação direta do Worker. Não é propagado por Service Bindings e não é disponibilizado ao Worker de usuário atrás do roteador de Static Assets. Portanto, o backend API deve ser protegido como aplicação Access direta ou será necessário validar manualmente o cabeçalho `Cf-Access-Jwt-Assertion` com JWKS. Essa escolha depende da topologia real do deploy.

A identidade usa `sub` combinado com o issuer/team domain. E-mail não é chave de vínculo. O subject do Access pode mudar se o usuário for removido e readicionado à organização.

## Próximas etapas

1. Confirmar a topologia de proteção do API Worker.
2. Confirmar o formato de identidade emitido no ambiente real de Access.
3. Fechar e testar o schema D1 de identidades.
4. Definir política de vinculação e substituição de identidades.
5. Só então habilitar rotas de negócio.

Não publicar, provisionar recursos remotos nem configurar secrets automaticamente.
