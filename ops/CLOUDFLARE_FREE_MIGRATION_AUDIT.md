# Migração integral da Vercel para Cloudflare Workers Free

**Estado:** preparação em branch de homologação. O Worker não foi publicado, nenhum secret foi cadastrado e o domínio oficial continua apontando para a infraestrutura atual.

## Arquitetura escolhida

- Cloudflare Pages hospeda somente a prévia estática fictícia e isolada.
- Cloudflare Workers + Static Assets é o destino para a aplicação completa e as rotas `/api/*`.
- Supabase permanece como banco, autenticação, Edge Functions e agendamentos existentes.
- Movidesk e Zenvia continuam sendo integrações externas, acessadas apenas por rotas protegidas.
- Vercel permanece intacta até paridade, homologação e autorização explícita de corte.

Os arquivos HTML/CSS/JS estáticos são servidos pelo binding `ASSETS`; somente chamadas `/api/*` executam o Worker.

## Cotas gratuitas e limites internos

Documentação Cloudflare consultada em 08/12/2026:

| Recurso | Cloudflare Free | Limite interno da migração |
|---|---:|---:|
| Invocações HTTP | 100.000/dia | Planejar até 60.000/dia; alertar em 75%; suspender rotas de alto consumo em 85% |
| CPU por invocação | 10 ms | `cpu_ms = 10`; medir p95 abaixo de 8 ms |
| Subrequests | 50 por invocação | `subrequests = 20` |
| Conexões externas simultâneas | 6 | Máximo 4 |
| Memória | 128 MB | Paginação e payloads limitados |
| Arquivos estáticos | Requests gratuitos/ilimitados | Fora do Worker por `run_worker_first = ["/api/*"]` |

Não habilitar plano pago ou cobrança adicional para contornar limites. Ao esgotar as 100.000 invocações, o Cloudflare Free rejeita chamadas dinâmicas; os assets estáticos continuam servidos.

Rate Limiting API é aproximada e aplicada separadamente por localidade, não é um teto global rígido. As cotas da conta são a proteção rígida contra cobrança; os limites por rota reduzem abuso e tempestades de chamadas.

Fontes oficiais:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Inventário de rotas

| Rota | Estado | Limites e observações |
|---|---|---|
| `/api/auth` | Implementada no Worker, não publicada | GET entrega somente configuração pública; POST valida a identidade Google autorizada via Supabase |
| `/api/public-config` | Implementada no Worker, não publicada | Entrega URL e chave pública; rejeita JWT service-role |
| `/api/movidesk` | Implementada no Worker, não publicada | GET somente leitura; allowlist de e-mails; página até 100 e payload até 1,5 MB; até duas chamadas externas; sem retry no handler |
| `/api/audit-forecast-variances` | Implementada no Worker, não publicada | Admin ativo; até 500 snapshots/1 MB; até três leituras externas sequenciais; binding rate limit obrigatório |
| `/api/audit-ticket-lookup?id=...` | Implementada no Worker, não publicada | Admin ativo; ID exato; um registro/1 MB; até três leituras externas; binding rate limit obrigatório |
| `/api/ticket-manager` | Pendente | Usa service-role, leitura e escrita, sincronização de tickets e monitorias; requer ambiente Supabase separado para homologação |
| `/api/audit?route=inspection` | Pendente/bloqueada | Tem GET e POST, pode consultar históricos e gravar snapshots; não migrar até ambiente isolado e revisão de escrita |
| `/api/audit?route=forecast` | Coberta pela rota direta acima | A nova rota direta mantém a regra admin e limita a leitura consolidada |
| `/api/audit?route=production-flow` | Bloqueada até redesenho | Handler atual pode fazer até 80 leituras Supabase, 50 consultas Movidesk ao cadastro de pessoas e outras quatro leituras por solicitação: aproximadamente 134 chamadas externas. Também processa históricos completos de até 20.000 tickets |
| `/api/audit-direct-report-preview` | Bloqueada até reprojeto | Até 20.000 apontamentos em páginas de 1.000; precisa agregação por data no banco e período estrito |
| `/api/audit-direct-comparisons` | Bloqueada até reprojeto | Até 100.000 linhas por tabela; incompatível com o limite interno de 20 subrequests |
| `/api/audit-production-metrics` | Bloqueada até reprojeto | Pode ler 20.000 tickets e 20.000 apontamentos e incluir Zenvia/Triagem |
| `/api/voice-reconciliation` | Bloqueada até reprojeto | Paginação Movidesk/Zenvia/ramais pode exceder subrequests e CPU |
| `/api/estimar` | Pendente/avaliar uso | Pode chamar Gemini; não ativar IA externa sem cota e limite de custo aprovados |
| `/api/audit-report-source` | Pendente/confirmar uso | Secret de integração próprio; depende de confirmação de uso e autorização |
| `/api/diagnostico-env` | Não migrar | Diagnóstico expõe estado de ambiente e não tem autenticação visível |
| `/server/*` | Não expor | Sem fallback para Vercel; rotas ainda não migradas retornam 404 |

As rotas em falta não têm proxy ou fallback para Vercel. Isso evita expor inadvertidamente endpoints ainda não migrados.

## Limites específicos por rota

- Movidesk: `MOVIDESK_RATE_LIMIT` recomendado em **250 chamadas por usuário/60s**, pois o frontend admite até 20.000 tickets em páginas de 100 (200 páginas por sincronização completa). O cliente agora interrompe imediatamente em HTTP 429, sem repetir seis vezes a mesma página.
- Auditoria de previsões e busca individual: `AUDIT_FORECAST_RATE_LIMIT` e `AUDIT_LOOKUP_RATE_LIMIT` recomendados em **10 chamadas por IP/60s** cada.
- Os três bindings têm namespace IDs inteiros exclusivos e distintos; ainda estão comentados em `wrangler.worker.toml` até a conta e a configuração final estarem prontas.
- Não adicionar polling, Cron Trigger, fila ou sincronização nova ao Worker. Reaproveitar os agendamentos Supabase existentes.
- Não armazenar em cache dados pessoais ou respostas autenticadas.

## Trabalho já preparado

- Prévia estática de balancetes com dados fictícios em `cloudflare-preview/`.
- Página `404.html` de prévia e cabeçalhos restritivos.
- Worker em `workers/index.js`, com allowlist explícita para as cinco rotas já migradas.
- Cinco handlers em `workers/routes/`, todos sem secrets embutidos.
- `wrangler.worker.toml` com Static Assets, CPU 10 ms e subrequests 20.
- Testes sintéticos de autenticação Google, ACL admin, paginação, rate limit, 429, tamanho de resposta, não exposição de tokens e roteamento.
- Último workflow validado: **53 testes aprovados, zero falhas**; smoke tests locais de Pages e Worker aprovados. Execução: https://github.com/PerformanceArquem/central-auditoria/actions/runs/48121877106.

## Bloqueio atual de criação do projeto Cloudflare

A conexão Cloudflare está autenticada e a conta foi identificada. A listagem confirmou **zero projetos Pages e zero Workers** existentes nessa conta. Uma tentativa de criar o projeto Pages ligado ao GitHub recebeu HTTP 401, código Cloudflare 8000011, com mensagem de problema interno na instalação GitHub do Pages. Nenhum projeto foi criado e nenhum deploy ocorreu.

O problema foi reportado à Cloudflare; protocolo de feedback: `67a9ce6b-72f1-4db8-a60f-772feb41ec61`. A criação do projeto/deploy deve aguardar a correção da integração GitHub.

## Redesenho pendente de production-flow

O diagnóstico e os critérios de migração estão em `ops/CLOUDFLARE_PRODUCTION_FLOW_REDESIGN.md`. O desenho proposto reaproveita o pipeline de sincronização existente, prepara uma tabela/view consolidada de eventos e usa uma RPC de leitura limitada. A resposta inicial deve incluir resumo e no máximo 500 chamados; histórico individual deve ser carregado sob demanda. Não criar novo cron ou leitura de 20.000 tickets por abertura do relatório.

## Pendências antes de publicar

1. Corrigir a instalação GitHub do Cloudflare Pages ou escolher o fluxo de deploy Worker/API que não dependa dessa integração; sem contornar permissões ou automatizar produção.
2. Configurar Cloudflare Access nas prévias antes de divulgar qualquer URL.
3. Configurar os três namespaces rate limit com IDs distintos, somente depois da conta estar pronta.
4. Usar secrets apenas no ambiente Preview e somente contra projeto Supabase de homologação isolado. Nunca copiar service-role de produção.
5. Concluir o redesenho de production-flow, comparativos, métricas e conciliação antes de migrar essas rotas.
6. Medir CPU, subrequests, resposta e uso multiusuário com dados sintéticos.
7. Testar login, permissões, monitoria, relatórios, PDFs/Excel e integrações.
8. Preparar rollback para Vercel; só cortar domínio ou desligar Vercel após homologação completa e autorização explícita.

## Situação atual e proteções

- PR #250 está OPEN, DRAFT e não merged.
- Nenhum projeto Cloudflare foi criado; nenhum Worker foi publicado.
- Nenhuma secret foi configurada/copied; nenhuma chave service-role foi usada.
- Nenhum deploy de produção, SQL, Edge Function, cron, e-mail ou alteração DNS foi executado.
- Vercel e domínio oficial permanecem intactos.
