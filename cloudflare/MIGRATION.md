# Cloudflare homologation — Central de Auditoria ARQUEM

Branch isolada: `migration/cloudflare-production-readiness`, criada a partir da `main` atual. A branch antiga `migration/cloudflare-workers-homologation` permanece preservada como referência e rollback.

## Arquitetura

- GitHub `main` é a base de código da aplicação; esta branch acrescenta o runtime Cloudflare e correções necessárias à homologação.
- Cloudflare Worker `central-auditoria-homologacao` publica a interface e encaminha APIs no próprio Worker.
- Supabase permanece no projeto existente `dvaaicqajlppuigeyejr`; não criar banco, não alterar schema e não migrar dados.
- Movidesk é consultado pelo Worker e pelas Edge Functions existentes; sincronizações agendadas permanecem no Supabase.
- Zenvia Voice é integrada pelos handlers oficiais `api/audit-production-metrics.js` e `api/voice-reconciliation.js`.
- Vercel e seu projeto/configuração de produção permanecem intactos.

## APIs roteadas no Worker

- `/api/movidesk`, `/api/ticket-manager`, `/api/audit-ticket-lookup`, `/api/audit-forecast-variances`, `/api/audit-direct-comparisons`
- `/api/audit-production-metrics` usa o handler de produção da branch atual, incluindo `mode=zenvia`.
- `/api/voice-reconciliation` usa o handler atual de conciliação Zenvia × Movidesk.
- `/api/auth`, `/api/public-config`, `/api/email-delivery-control` e `/api/audit-production-flow`.

Os handlers de voz validam a sessão e o perfil administrativo. O alias `ZENVIA_ACCESS_TOKEN` é aceito como fallback para `ZENVIA_VOICE_ACCESS_TOKEN`, pois esse segredo já existe no Worker de homologação.

## Configuração e segurança

- `SUPABASE_URL` aponta para o projeto existente; `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` estão vinculadas ao Worker.
- `MOVIDESK_TOKEN` está configurado como segredo no Worker; as Edge Functions de sincronização estão ativas.
- Configurações de fila/ramais Zenvia serão armazenadas como bindings secretos no Worker, sem gravá-las no Git.
- `ZENVIA_URA_DID_NUMBERS` não pode ser copiado do ambiente Vercel pelo conector porque está armazenado como variável sensível e não é revelado. A conciliação por DID permanece fail-closed até esse segredo existir no Worker; não inventar nem inferir DIDs.
- `ZENVIA_URA_SCOPE_CONFIRMED` já está marcado como true na Vercel, mas não será usado para contornar a ausência da lista DID.
- Logs e traces do Worker ficam habilitados para observar erros de integração sem registrar credenciais.
- A interface dos relatórios automáticos é HTML/texto no corpo do e-mail; sem anexos PDF/XLSX. Nenhum envio real será usado nos testes.

## Critérios de homologação

1. Assets locais da interface publicados recursivamente a partir das referências reais do HTML/JS/CSS.
2. Leituras de monitoria e alertas conferidas no banco; autenticação real da interface ainda exige sessão administrativa legítima.
3. Prévia executiva HTML-only consultada sem envio; a ação administrativa exige sessão legítima e não será contornada com service role.
4. CORS da Edge Function `audit-email-dispatch` inclui a origem exata do Worker.
5. Movidesk: token presente no Worker e sincronização Supabase verificada por estado/cron/logs.
6. Zenvia: handlers roteados; handshake externo depende do token real disponível no Worker. A conciliação DID só é liberada quando a lista DID protegida estiver configurada.
7. Domínio/DNS de produção só será trocado depois de todos os testes reais e do plano de rollback.

## Restrições mantidas

- Sem alterações de schema ou dados do Supabase.
- Sem execução de ações que alterem tickets no Movidesk.
- Sem gravação, alteração de URA ou envio de mensagens na Zenvia durante os testes.
- Sem envio de e-mails reais.
- Sem troca de domínio/DNS de produção nesta fase.
