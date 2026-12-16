# Avaliação de topologia — Cloudflare Access e API Worker

Data da verificação: 2026-12-16  
Branch de referência: `feat/cloudflare-worker-foundation`

## Evidências consultadas (somente leitura)

### Aplicação Cloudflare Access existente

Foi localizada uma única aplicação Access na conta de homologação:

- Nome: `Arquem Central Auditoria - Previews`
- ID: `e3d4a48e-3496-464c-9842-0eab26f834e2`
- Tipo: `self_hosted`
- Domínio: `*.central-auditoria-homologacao.pages.dev`
- Audience: `77220677980fe5a6c69b7d2d38dd8636be6979a801e04ddcb7d18f8a746550d4`
- Política: Allow para o endereço institucional `performance@arquem.com.br`
- Duração de sessão: `24h`

Essa aplicação protege previews Pages. Ela não comprova proteção de uma API Worker independente.

### Worker existente

A listagem de Workers retornou `central-auditoria`:

- `has_assets: true`
- `has_modules: false`
- `bindings: []`
- `routes: null`

O Worker observado é baseado em assets e não apresenta módulos de código nem binding D1 na configuração consultada. A existência desse Worker não comprova que o código desta branch esteja implantado nele.

## Consequência para autenticação

A documentação oficial do Cloudflare informa que:

1. `ctx.access` é disponibilizado quando Access autentica diretamente a invocação do Worker.
2. O Worker de usuário que executa atrás do roteador interno de Static Assets não recebe `ctx.access`.
3. A identidade completa retornada pelo Access inclui `user_uuid`; o token de aplicação contém `sub`.
4. O issuer e audience devem corresponder à aplicação que protege o endpoint.

O módulo atual `src/access-auth.js` usa `ctx.access` e `identity.user_uuid`. Esse contrato é compatível com a identidade completa documentada, mas só poderá ser usado se a API for invocada diretamente em um Worker com Access aplicado a essa entrada.

## Arquitetura recomendada para homologação

1. Manter o Pages existente como interface estática protegida pela aplicação atual.
2. Criar, em etapa futura e com autorização específica, um Worker de API separado, sem Static Assets.
3. Proteger o hostname de API com uma aplicação Access própria e política institucional aprovada.
4. Configurar D1 como binding apenas depois de validar schema e ambiente local.
5. Usar o issuer e a audience da aplicação de API, não reutilizar automaticamente a audience do Pages.
6. Testar chamadas autenticadas, não autenticadas, usuário não vinculado, usuário suspenso e papel insuficiente.
7. Só então integrar o frontend à API.

Uma alternativa é validar manualmente o cabeçalho `Cf-Access-Jwt-Assertion` com JWKS, issuer e audience. Essa alternativa exige implementação e testes criptográficos próprios; não deve ser misturada ao fluxo `ctx.access` sem decisão arquitetural explícita.

## Pendências bloqueantes

- Confirmar o hostname definitivo da API.
- Confirmar o domínio de equipe/issuer oficial da conta.
- Criar e aprovar aplicação Access específica da API (não executado).
- Confirmar se a API será invocada diretamente, sem roteador de Static Assets ou Service Binding.
- Implementar teste de runtime na topologia real.
- Provisionar D1 somente após homologação local (não executado).
- Não há confirmação de identidade institucional individual além da política Access atual, que permite apenas o endereço acima.

## Limites desta etapa

Nenhuma aplicação Access, política, Worker, rota, domínio, binding, D1, R2 ou secret foi criado ou alterado. Nenhum deploy, migração, importação de usuários, sync, merge ou cutover foi executado. A produção e a configuração Vercel permanecem intocadas.
