# Central de Auditoria — Worker (fundação)

Este diretório inicia a implementação isolada do backend Cloudflare.

## Estado atual

- Worker mínimo com endpoint de saúde.
- Respostas JSON com cabeçalhos de segurança básicos.
- Rotas `/api/*` permanecem desabilitadas e respondem HTTP 501.
- Nenhuma conexão com Supabase.
- Nenhum binding D1 ou R2 configurado.
- Nenhuma autenticação simulada ou bypass de Cloudflare Access.

**Este scaffold não é um backend operacional e não deve ser publicado.**

## Execução dos testes

Na raiz do repositório, com Node.js:

```bash
node --test cloudflare-worker/tests/*.test.mjs
```

Os testes usam o runner nativo do Node e não exigem dependências externas.

## Próximas etapas

1. Confirmar o contrato de identidade e os claims efetivamente emitidos pelo Cloudflare Access.
2. Fechar o schema D1 e suas migrações locais.
3. Implementar validação JWT no Worker; nunca confiar em identidade enviada pelo browser.
4. Adicionar bindings somente em ambiente local/homologação.
5. Implementar consultas read-only antes de qualquer operação de escrita.
6. Testar atomicidade, concorrência e autorização.
7. Configurar R2 privado depois da habilitação da conta.

Não criar `wrangler.toml`/configuração Wrangler por conveniência: a escolha de CLI e configuração deve seguir o padrão Cloudflare adotado no repositório. Não instalar ferramenta nem publicar automaticamente.
