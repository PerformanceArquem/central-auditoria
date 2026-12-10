# Migração da Central de Auditoria para Cloudflare Free

**Atualizado em:** 08/12/2026  
**Estado:** homologação inicial do Pages concluída; migração operacional ainda em preparação.  
**Regra de segurança:** Vercel e Supabase de produção permanecem intactos até paridade funcional, homologação completa, plano de rollback e autorização explícita.

## Arquitetura-alvo

- Cloudflare Pages/Workers para assets estáticos e rotas de API que forem aprovadas.
- Supabase continua como banco, autenticação, Edge Functions e agendamentos existentes.
- Movidesk e Zenvia permanecem como integrações externas, acessadas somente por endpoints protegidos.
- Não duplicar crons, polling, backfills ou sincronizações no Cloudflare.
- Não habilitar plano pago, cobrança por uso ou serviços adicionais sem autorização.

## Cotas e limites de desenho

| Recurso | Limite Free considerado | Limite interno do projeto |
|---|---:|---:|
| Invocações HTTP de Workers | 100.000/dia | Planejar até 60.000/dia; alertar em 75%; suspender rotas de alto consumo em 85% |
| CPU por invocação | 10 ms | 10 ms configurados; medir p95 abaixo de 8 ms |
| Subrequests por invocação | 50 | Máximo 20 |
| Conexões externas simultâneas | 6 | Máximo 4 |
| Memória | 128 MB | Paginação e payloads limitados |
| Pages assets estáticos | Requests de assets sem cobrança de Workers | Manter fora do Worker com roteamento apenas de /api/* |

Rate Limiting é uma proteção por rota e localização, não um teto global rígido. O limite diário do plano Free continua sendo a restrição rígida. Não aumentar limites de CPU/subrequests para contornar a cota.

Fontes oficiais:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Estado real do Pages de homologação

Projeto: `central-auditoria-homologacao`  
URL da prévia da branch: https://homologacao-voice-report-dir.central-auditoria-homologacao.pages.dev

Configuração confirmada pela API Cloudflare em 08/12/2026:
- Repositório GitHub conectado: `PerformanceArquem/central-auditoria`.
- Branch de produção configurada como `main`, mas **deploys de produção desativados**.
- Previews permitidas apenas para `homologacao/*`.
- Caminho incluído no deploy: `cloudflare-preview/*`.
- Diretório de saída: `cloudflare-preview`; comando de build vazio.
- Comentários automáticos em PR desativados.
- O deployment atual é ambiente `preview`, build e deploy concluídos com sucesso.
- O projeto informa `uses_functions=false`: esta entrega é somente estática e não contém Pages Functions/Worker.
- Lista de deployments consultada em 08/12/2026: **14 registros de preview**; 1 deployment concluído com sucesso e 13 registros ignorados por `path_config` (alterações fora de `cloudflare-preview/*`); **0 deployments de produção**. O alias funcional permanece vinculado ao deployment concluído.
- Nenhuma variável de ambiente foi configurada no Pages.

## Proteção da prévia

- Cloudflare Access aplicado ao padrão `*.central-auditoria-homologacao.pages.dev`.
- Login por One-time PIN; somente o endereço autorizado `performance@arquem.com.br` está na política de allow.
- Verificação anônima anterior retornou `login_required`, confirmando que a prévia não é aberta publicamente.
- Não compartilhar o endereço raiz do projeto; usar o alias de branch acima.
- Não adicionar outros e-mails à política sem autorização.

## O que a prévia contém

A entrega atual é uma demonstração visual com dados sintéticos:
- Balancete de Inteligência para Testes (QA), Qualidade, Implantação, Sucesso do Cliente e Treinamento.
- Balancete de Suporte limitado ao setor Suporte.
- Alternância de abas, indicadores, tabelas e impressão local para PDF.
- Sem acesso ao Supabase, Movidesk, Zenvia, Gmail ou APIs operacionais.
- Sem leitura ou escrita de dados reais e sem envio de e-mails.

**A aplicação operacional completa ainda não está migrada para Cloudflare.**

## Compatibilidade dos contratos do frontend

A comparação foi feita entre o `index.html` atual da aplicação, os handlers Vercel existentes e os cinco handlers preparados no Worker. Resultado:

| Rota | Uso observado no frontend | Contrato verificado | Situação |
|---|---|---|---|
| `/api/public-config` | Inicialização do cliente Supabase | `{supabaseUrl, supabaseAnonKey}` | Compatível |
| `/api/auth` | Allowlist de destino em `tmFetch`; não há chamada direta no fluxo atual de login | GET `{url,key}`; POST legado valida identidade Google verificada | Mantida por compatibilidade; não substitui o login atual |
| `/api/movidesk` | Sincronização e varredura de tickets via `tmFetch` | Query `$select/$expand/$filter/$orderby/$top/$skip`; resposta array | Compatível; retry interno do Worker removido deliberadamente |
| `/api/audit-forecast-variances` | Auditoria automática de previsões | `{ok,source,generatedAt,items[]}` com os campos usados na tela | Compatível |
| `/api/audit-ticket-lookup?id=...` | Busca individual na aba Projetos | `{found,ticket:{id,subject,client,status}}` ou `{found:false,id}` | Compatível |

Observações relevantes:
- O login atual da aplicação usa `client.auth.signInWithPassword` após carregar `/api/public-config`. O POST de `/api/auth` verifica uma identidade Google específica, igual à regra já existente em `api/_session.js`; o código atual do navegador não o chama diretamente. Não trocar o login atual por esse endpoint sem uma alteração funcional separada e revisão de autenticação.
- O handler Movidesk do Worker mantém os seis parâmetros permitidos, paginação máxima de 100 linhas e offset até 1.000.000. Diferentemente do handler Vercel antigo, ele não repete a chamada ao provedor dentro do Worker. O frontend desta branch interrompe a sincronização principal no primeiro HTTP 429, sem repetir automaticamente a página; a varredura histórica também aborta em 429. O comportamento reduz consumo e protege a cota, devendo ser preservado nos testes de volume sintético.
- As rotas administrativas mantêm a ACL de `admin` ativo e exigem bindings de rate limit. As respostas administrativas têm limite de 1 MB e continuam sem cache.
- A verificação estrutural de contratos foi adicionada em `tests/cloudflare-frontend-contract.test.mjs` e ao workflow `Validate isolated Cloudflare preview`.

## Bloqueio do pacote de assets para Worker

O arquivo `wrangler.worker.toml` ainda define `assets.directory = "./cloudflare-preview"`. Isso é intencional para os smoke tests locais sem secrets e serve somente a demonstração sintética. **Não usar essa configuração para publicar a aplicação operacional**, pois ela serviria a página demonstrativa, não o frontend completo da Central.

Antes de qualquer publicação do Worker completo, será necessário criar um diretório de build/saída próprio com os assets operacionais explicitamente permitidos, conferir que não inclui arquivos de servidor, testes, documentação, arquivos internos ou secrets, e validar as rotas de API em conjunto com esse bundle. A prévia atual do Pages continua isolada e não representa o frontend completo.

## Compatibilidade dos contratos do frontend

A comparação foi feita entre o `index.html` atual da aplicação, os handlers Vercel existentes e os cinco handlers preparados no Worker. Resultado:

| Rota | Uso observado no frontend | Contrato verificado | Situação |
|---|---|---|---|
| `/api/public-config` | Inicialização do cliente Supabase | `{supabaseUrl, supabaseAnonKey}` | Compatível |
| `/api/auth` | Allowlist de destino em `tmFetch`; não há chamada direta no fluxo atual de login | GET `{url,key}`; POST legado valida identidade Google verificada | Mantida por compatibilidade; não substitui o login atual |
| `/api/movidesk` | Sincronização e varredura de tickets via `tmFetch` | Query `$select/$expand/$filter/$orderby/$top/$skip`; resposta array | Compatível; retry interno do Worker removido deliberadamente |
| `/api/audit-forecast-variances` | Auditoria automática de previsões | `{ok,source,generatedAt,items[]}` com os campos usados na tela | Compatível |
| `/api/audit-ticket-lookup?id=...` | Busca individual na aba Projetos | `{found,ticket:{id,subject,client,status}}` ou `{found:false,id}` | Compatível |

Observações relevantes:
- O login atual da aplicação usa `client.auth.signInWithPassword` após carregar `/api/public-config`. O POST de `/api/auth` verifica uma identidade Google específica, igual à regra já existente em `api/_session.js`; o código atual do navegador não o chama diretamente. Não trocar o login atual por esse endpoint sem uma alteração funcional separada e revisão de autenticação.
- O handler Movidesk do Worker mantém os seis parâmetros permitidos, paginação máxima de 100 linhas e offset até 1.000.000. Diferentemente do handler Vercel antigo, ele não repete a chamada ao provedor dentro do Worker. O frontend desta branch interrompe a sincronização principal no primeiro HTTP 429, sem repetir automaticamente a página; a varredura histórica também aborta em 429. O comportamento reduz consumo e protege a cota.
- As rotas administrativas mantêm a ACL de `admin` ativo e exigem bindings de rate limit. As respostas administrativas têm limite de 1 MB e continuam sem cache.
- A verificação estrutural de contratos foi adicionada em `tests/cloudflare-frontend-contract.test.mjs` e ao workflow `Validate isolated Cloudflare preview`.

## Bloqueio do pacote de assets para Worker

O arquivo `wrangler.worker.toml` ainda define `assets.directory = "./cloudflare-preview"`. Isso é intencional para os smoke tests locais sem secrets e serve somente a demonstração sintética. **Não usar essa configuração para publicar a aplicação operacional**, pois ela serviria a página demonstrativa, não o frontend completo da Central.

Antes de qualquer publicação do Worker completo, será necessário criar um diretório de build/saída próprio com os assets operacionais explicitamente permitidos, conferir que não inclui arquivos de servidor, testes, documentação, arquivos internos ou secrets, e validar as rotas de API em conjunto com esse bundle. A prévia atual do Pages continua isolada e não representa o frontend completo.

## Inventário de assets do frontend para o pacote Cloudflare

A leitura do `index.html` da branch identificou 18 arquivos locais referenciados diretamente e os módulos transitivos usados por auditoria, monitoria e painel de alertas. A lista explícita de dependências está protegida pelo teste `tests/cloudflare-frontend-contract.test.mjs`.

- Arquivos de interface: `ui/theme.js`, `ui/workspace.js`, `ui/workspace.css`, `ui/theme.css`, `ui/dashboard.css`, `ui/ticket-inspection.mjs`, `ui/live-management-dashboard.mjs`, `ui/ura-periods.js`, `ui/ura-recording.js`.
- Relatórios e módulos principais: `ai-reports.js`, `intelligence-triage.js`, `production-flow.js`, `email-delivery-control.js`, `email-report-catalog.js`.
- Monitoria: `monitoria-official-export.js`, `monitoria-ui.js`, `monitoria-packages.js`, `monitoria-chat-view.js`, `monitoria-chat-pdf.js`, `monitoria-evidence-download.js`, `monitoria-selection.js`, `monitoria-manual.js`, `monitoria-unified-layout.js`.
- Dependências locais de auditoria: `lib/ticket-manager-insights.mjs`, `lib/sector-traceability.mjs`, `lib/preventive-risk-radar.mjs`, `lib/ticket-inspection.mjs`, `lib/live-management-dashboard.mjs`, `lib/ticket-delay-risk.mjs`.
- Painel de alertas: `alert-center/preview.html` e seus módulos locais `engine.mjs`, `robot-dashboard.mjs`, `robot-triage.mjs`, `triage-auth.mjs`, `triage-message.mjs`, `schedule.mjs`, `recipient-test.mjs`, `trigger-preview.mjs`, `daily-integration.mjs`, `appointments.mjs`, `triage-history.mjs`, `daily-adapter.mjs` e `report-exclusions.mjs`.

A página também depende de bibliotecas CDN externas: Supabase JS, Chart.js, PapaParse, jsPDF, jsPDF-AutoTable, JSZip e XLSX. Não copiar bibliotecas ou arquivos internos do repositório de forma indiscriminada. O futuro pacote deve ser montado por allowlist, incluindo apenas assets públicos e módulos transitivos, e excluindo código de servidor, funções Supabase, testes, documentação, scripts administrativos, arquivos de CI e quaisquer arquivos de configuração/secrets.

O frontend referencia nove caminhos `/api/*`: `/api/public-config`, `/api/auth`, `/api/movidesk`, `/api/audit-forecast-variances`, `/api/audit-ticket-lookup`, `/api/audit-direct-comparisons`, `/api/audit-production-metrics`, `/api/ticket-manager` e `/api/voice-reconciliation`. Cinco estão preparados no Worker; quatro seguem pendentes/bloqueados. Portanto, mesmo com o pacote estático pronto, a Central completa ainda não pode ser ativada no Cloudflare sem concluir essas rotas.

## Inventário de rotas para migração

| Rota | Situação | Guardrails |
|---|---|---|
| `/api/auth` | Implementada no Worker da branch; não publicada | Login Google e validação de identidade via Supabase |
| `/api/public-config` | Implementada na branch; não publicada | Somente URL/chave pública; rejeitar service-role |
| `/api/movidesk` | Implementada na branch; não publicada | GET somente leitura; página até 100; resposta até 1,5 MB; sem retry automático |
| `/api/audit-forecast-variances` | Implementada na branch; não publicada | Admin ativo; até 500 snapshots/1 MB; rate limit obrigatório |
| `/api/audit-ticket-lookup?id=...` | Implementada na branch; não publicada | Admin ativo; um chamado exato/1 MB; rate limit obrigatório |
| `/api/ticket-manager` | Pendente | Usa service-role e operações de leitura/escrita; exige Supabase isolado para homologação |
| `/api/audit?route=inspection` | Pendente/bloqueada | Tem leitura e escrita; depende de ambiente isolado |
| `/api/audit?route=production-flow` | **Bloqueada até redesenho; não portar diretamente** | Pior caso estimado em 134 chamadas externas e processamento de até 20.000 tickets |
| `/api/audit-direct-report-preview` | Bloqueada até reprojeto | Até 20.000 apontamentos; agregar no banco |
| `/api/audit-direct-comparisons` | Bloqueada até reprojeto | Pode ler até 100.000 linhas |
| `/api/audit-production-metrics` | Bloqueada até reprojeto | Pode ler até 20.000 tickets e 20.000 apontamentos |
| `/api/voice-reconciliation` | Bloqueada até reprojeto | Paginação Movidesk/Zenvia/ramais pode exceder CPU e subrequests |
| `/api/estimar` | Pendente/avaliar | Gemini exige limites e aprovação de consumo |
| `/api/audit-report-source` | Pendente/confirmar uso | Secret próprio e confirmação de uso |
| `/api/diagnostico-env` | Não migrar | Diagnóstico de ambiente não deve ser exposto |
| `/server/*` | Não expor | Sem fallback para Vercel; rotas não migradas devem permanecer indisponíveis no Worker |

As rotas implementadas no branch usam allowlist explícita. Rotas pendentes não devem receber proxy ou fallback para Vercel.

## Limites por integração

- Movidesk: página de no máximo 100 registros; varredura do frontend limitada a 20.000 tickets (até 200 páginas). Limite recomendado de 250 solicitações/usuário/60s para a rota de sincronização. Em HTTP 429, interromper a sincronização sem repetir a mesma página.
- Auditoria de previsões e busca individual: 10 solicitações/IP/60s cada.
- Cada binding de rate limit deve usar namespace ID exclusivo. Os bindings ainda precisam ser provisionados e vinculados antes de qualquer deploy de Worker.
- Não armazenar em cache dados pessoais ou respostas autenticadas.

## Rotas de grande volume: production-flow

A rota atual pode consultar até 20.000 tickets em 80 páginas Supabase, até 5.000 pessoas Movidesk em 50 páginas e mais quatro leituras de autenticação/ACL/estados. O pior caso avaliado é aproximadamente 134 chamadas externas, além do processamento dos históricos completos. O desenho direto ultrapassa o limite interno de 20 subrequests e pode exceder 10 ms de CPU.

Redesenho proposto em `ops/CLOUDFLARE_PRODUCTION_FLOW_REDESIGN.md`:
1. Reaproveitar o pipeline de sincronização existente, sem criar cron ou polling novo.
2. Materializar fatos de movimentação em read model/tabela ou view no Supabase de homologação.
3. Agregar por data e período em RPC indexada; resposta inicial com no máximo 500 chamados.
4. Carregar histórico individual somente sob demanda.
5. Não sinalizar cobertura completa quando a sincronização estiver incompleta ou desatualizada.

Não executar SQL ou alterar Edge Functions para esse redesenho sem ambiente isolado e autorização explícita.

## Testes e validações conhecidos

- Suíte Cloudflare completa: **61 testes aprovados, 0 falhas** — [run 48137186193](https://github.com/PerformanceArquem/central-auditoria/actions/runs/48137186193).
- Smoke test local do Pages estático e smoke test do Worker Static Assets: ambos aprovados.
- A suíte verifica contratos de APIs, dependências estáticas, allowlist e comportamento fail-closed sem secrets.
- Os testes usam dados sintéticos. Não equivalem a validação visual final de relatórios PDF/XLSX nem a homologação da aplicação operacional completa.

## Próximas etapas seguras

1. Revisar o worker e os handlers de leitura com testes por rota; manter todos sem deploy.
2. Provisionar bindings de rate limit apenas quando forem necessários para o primeiro deploy de homologação e após confirmar IDs distintos.
3. Criar/confirmar ambiente Supabase separado, sem copiar secrets de produção.
4. Migrar e testar uma rota por vez, começando pelas leituras pequenas; medir CPU, subrequests, tamanho e volume multiusuário.
5. Resolver o redesenho de production-flow, comparativos, métricas e conciliação antes de portá-los.
6. Homologar login, permissões, monitoria, relatórios, PDFs/Excel e integrações com dados sintéticos e ambiente isolado.
7. Preparar e testar rollback. Somente depois de paridade funcional e autorização explícita avaliar o corte da Vercel.

## Proteções em vigor

- PR #250 permanece OPEN/DRAFT e não merged.
- Deploy de produção do Pages está desativado; a consulta confirmou zero deployments de produção.
- Nenhum Worker operacional foi publicado.
- Nenhuma secret operacional foi cadastrada no Pages.
- Nenhum SQL, deploy de Edge Function, alteração de cron, envio real de e-mail ou mudança de DNS foi executado nesta etapa.
- Vercel e domínio oficial permanecem intactos.
