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
- Lista de deployments consultada em 08/12/2026: **1 preview e 0 produção**.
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

- Última execução da suíte principal registrada na descrição do PR: 53 testes aprovados, zero falhas.
- Última execução do workflow `Validate isolated Cloudflare preview` na cabeça do PR: run 48122553958, conclusão success.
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
