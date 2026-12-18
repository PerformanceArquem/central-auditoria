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


## Validação integrada — rodada de 18/12/2026

### Publicação Cloudflare

- Build mais recente da homologação: `b0e28fb6-043b-4da3-aaa4-2dac288b564e` — **success**.
- Worker ativo: `4484438a-cf01-4bb2-aae2-a3c7d6bba5f3`, 100% do tráfego de homologação.
- O build agora valida a sintaxe de todos os scripts JavaScript/MJS e de todos os blocos JavaScript inline de `index.html` antes de publicar.
- Removidos os geradores e botões de arquivos dos relatórios de Triagem, IA, Executivo e pacote gerencial de Monitoria. As prévias permanecem em HTML dentro da Central. Exportações operacionais de formulários e dados de outras telas não fazem parte do fluxo de anexos.
- A origem Cloudflare permanece somente em `workers.dev`; DNS e domínio de produção não foram alterados.

### Supabase e Edge Functions

- Projeto Supabase `dvaaicqajlppuigeyejr`: `ACTIVE_HEALTHY`, PostgreSQL 17.11.
- `audit-email-dispatch` versão **198**: CORS da homologação confirmado na allowlist; ação `support_peak_activity` presente; removidos novos rastreadores de confirmação de leitura e gates de anexos.
- `audit-ai-reports` versão **8**: filtros de chamados excluídos e `isDeleted` ativos.
- `intelligence-triage-report` versão **22**: agora lê os tickets da tabela espelho `audit_direct_tickets` do Supabase, em vez de buscar e detalhar cada ticket diretamente na API Movidesk durante a geração. Mantém exclusões oficiais e bloqueio de chamados excluídos; envio HTML-only usa o Web App Gmail já implantado, sem anexos e sem necessidade de publicar extensão Apps Script.
- A tentativa de publicação de uma extensão Apps Script separada falhou por autorização Google expirada (`invalid_grant`); nenhum código foi implantado por esse workflow. O fluxo atual não depende dessa publicação.

### Movidesk

- Cron jobs de sincronização ativos: `movidesk-direct-sync` e `movidesk-incremental-sync` a cada 5 minutos; sincronização recente de apontamentos em ciclos de 1–2 minutos.
- Logs de Edge Functions da sincronização Movidesk mostram respostas HTTP 200 no período consultado.
- Tabelas espelho: 6.388 tickets e 14.363 apontamentos. A consulta de fila encontrou 47 tickets com equipe `Inteligência` e serviço `Triagem`.
- A execução da Triagem em 17/12 falhou com HTTP 500 por timeout de 20 segundos ao consultar a API Movidesk. A versão 22 elimina esse caminho redundante e usa o espelho atualizado pelo cron.

### Zenvia

- Worker possui segredo `ZENVIA_ACCESS_TOKEN`, ID da fila e configurações de ramais/extension IDs. O código de métricas usa `ZENVIA_VOICE_ACCESS_TOKEN` como primeira opção e faz fallback para `ZENVIA_ACCESS_TOKEN`.
- A flag não sensível `ZENVIA_URA_SCOPE_CONFIRMED=true` foi replicada do ambiente Vercel para a homologação Cloudflare.
- A configuração `ZENVIA_URA_DID_NUMBERS` não está presente no Worker. No Vercel ela está armazenada como variável criptografada e não pode ser lida de volta para transferência automática. Por isso, a reconciliação específica de URA continua bloqueada; não presumir ou inventar números DID.
- As rotas `/api/audit-production-metrics` e `/api/voice-reconciliation` estão mapeadas no Worker. A conectividade externa Zenvia ainda não foi comprovada por uma chamada autenticada de ponta a ponta.

### Leitura, alertas e relatórios

- Monitoria no banco: 27 avaliações (19 aprovadas, 8 provisórias) e 3 alertas, todos em `routing_pending`.
- Suporte: 983 apontamentos nos últimos 30 dias. A distribuição por dia da semana foi lida do banco; a fonte não contém horário inicial/final, portanto não permite picos por hora.
- Pré-vias históricas prontas: 201 diárias e 57 semanais. Últimos períodos disponíveis na consulta: diária até 16/12 e semanal até 13/12.
- Snapshot da Triagem mais recente antes da correção: referência 16/12, 5 itens; o job de 17/12 teve timeout. A rotina `intelligence-triage-weekdays-09h` continua ativa e a versão 22 será verificada na próxima execução.
- A leitura direta do banco e a presença dos alertas foram confirmadas. A leitura pela interface com sessão administrativa, o preflight CORS real no navegador e uma nova prévia executiva não foram executados: não foi criada sessão artificial nem contornada a autenticação.
- Nenhum e-mail de teste foi enviado. O envio programado existente não foi manualmente disparado.

### Critérios para liberar produção

1. Confirmar a próxima execução agendada da Triagem sem timeout e com resultado HTML-only.
2. Executar leitura autenticada da Monitoria e abertura dos alertas com uma sessão administrativa legítima.
3. Gerar e revisar uma nova prévia executiva HTML sem enviar e-mail de teste.
4. Confirmar preflight CORS real no navegador da homologação.
5. Cadastrar a lista correta de `ZENVIA_URA_DID_NUMBERS` para liberar reconciliação de URA.
6. Somente então apresentar plano de cutover do domínio/DNS, com rollback preservando o projeto Vercel.

Uma verificação automática somente leitura foi agendada para 18/12/2026 às 09:15 (horário de Brasília), após a execução programada da Triagem. Ela não envia e-mails nem altera dados/configurações.

- A função `monitoria-ai` versão **19** permanece ativa, consulta a lista oficial `audit_reporting_excluded_ticket_ids` e usa o helper compartilhado `movidesk-action-validity` para impedir ações em chamados marcados como excluídos.

- `audit-email-dispatch` foi atualizado para a versão **199**: removidas referências de texto a Excel nos corpos de e-mail e adicionado bloqueio final caso o Apps Script retorne qualquer anexo. O remetente recebe somente assunto, texto, HTML e CC; o pacote de dados permanece interno para enriquecer o corpo.

- `alert-center-email-dispatch` versão **7** também passou a exigir `anexos === 0` na resposta do remetente. Assim, relatórios executivos, Triagem e alertas bloqueiam qualquer anexo no último ponto antes de considerar o envio aceito.
