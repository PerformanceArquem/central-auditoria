# Migração completa da Vercel para Cloudflare — plano Free

Status: auditoria e preparação somente. Nenhum projeto Cloudflare foi criado, nenhuma credencial foi configurada e nenhum domínio oficial foi alterado.

## Objetivo

Substituir a hospedagem e as rotas de backend atualmente servidas pela Vercel por Cloudflare Pages + Pages Functions/Workers, mantendo o Supabase como banco e autenticação e preservando as Edge Functions e os agendamentos que já executam no Supabase.

A migração não é uma simples troca de DNS. O código atual usa handlers no formato Vercel Node.js, process.env, req.query, req.body e res.status().json(). É necessária uma camada Cloudflare compatível, com testes específicos.

## Limites gratuitos a respeitar

Valores consultados na documentação oficial em 08/12/2026:

| Recurso | Cloudflare Free | Regra de projeto |
|---|---:|---|
| Workers / Pages Functions | 100.000 requisições/dia | Planejar até 60.000/dia; nenhum polling novo |
| CPU por chamada HTTP | 10 ms | Alvo p95 abaixo de 8 ms |
| Subrequisições por Worker request | 50 | Limite interno máximo de 20, incluindo autenticação e margem para retry |
| Conexões de saída simultâneas | 6 | Paralelismo interno máximo 4 |
| Memória | 128 MB | Payloads e agregações limitados |
| Builds Cloudflare Pages | 500/mês, 1 simultâneo | Somente homologação durante a migração |
| Assets estáticos | Requisições gratuitas e ilimitadas | Functions invocadas somente em /api/* |

A cota Workers/Pages Functions é compartilhada na conta. Ao exceder os limites do plano Free, novas operações desse tipo são recusadas. Não mudar para plano pago para contornar o limite.

O Rate Limiting API da Cloudflare é aproximado e separado por localidade; não substitui o limite rígido do plano nem oferece teto global exato.

Documentação oficial:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/functions/pricing/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Inventário das rotas Vercel

| Rota atual | Comportamento observado | Situação para Free |
|---|---|---|
| /api/auth | Configuração pública e validação de sessão Supabase | Primeira rota Pages Function preparada; validação de identidade Google em teste sintético |
| /api/public-config | Entrega URL e chave pública Supabase | Primeira rota Pages Function preparada; rejeita service-role JWT |
| /api/movidesk | Validação Supabase e proxy Movidesk, página até 100, retry limitado | Candidata com rate limit, intervalos e paginação controlados |
| /api/ticket-manager | Leitura/escrita em tabelas, lote máximo 5 tickets; estado até 1 MB | Candidata depois de preservar autorização, idempotência e limites de payload |
| /api/audit-ticket-lookup e /api/audit | Lookup, inspeção, previsões e fluxo Produção via módulos server | Auditar individualmente; cada módulo precisa orçamento de I/O e CPU |
| /api/audit-direct-report-preview | Até 20.000 linhas, páginas de 1.000 | Bloqueada até reduzir e testar janela/CPU |
| /api/audit-direct-comparisons | Até 100.000 linhas por tabela, páginas de 1.000; até 100 páginas por tabela | Não portar como está: pode exceder 50 subrequisições numa chamada |
| /api/audit-production-metrics | Pode buscar até 20.000 tickets e 20.000 apontamentos; 20 páginas por conjunto | Bloqueada até remover varredura ampla e provar CPU/subrequests |
| /api/voice-reconciliation | Paginação de chamadas Zenvia, tickets Movidesk e diretório de ramais; vários loops por provedor | Não portar como está: paginação potencial excede orçamento de subrequisições |
| /api/estimar | Regras locais e possibilidade de chamada externa Gemini; até 8 chamados por lote | Manter IA externa desativada até haver quota/custo explícito; regras locais podem ser avaliadas |
| /api/audit-report-source | Página de até 100 registros da tabela de tickets | Confirmar uso real e autorização antes de migrar |
| /api/diagnostico-env | Diagnóstico da presença de variáveis, sem autenticação visível | Não publicar; substituir por diagnóstico administrativo autenticado ou remover |
| /server/* | Roteado atualmente para 404 | Preservar 404; não abrir rotas adicionais |

As páginas estáticas usam diretamente /api/auth, /api/movidesk, /api/public-config, /api/ticket-manager, /api/audit-ticket-lookup, /api/audit-direct-comparisons, /api/audit-production-metrics e /api/voice-reconciliation. O roteador atual também mapeia caminhos amigáveis para /api/audit?route=....

## Arquitetura alvo

1. Cloudflare Pages serve HTML, JS, CSS e assets estáticos. Assets não devem invocar Functions.
2. Pages Functions recebe somente /api/* via _routes.json. Um adaptador converte Request/Response para a interface legada dos handlers enquanto cada rota é migrada e testada.
3. Node compatibility com process.env populado a partir de Secrets/Bindings Cloudflare. Segredos nunca são colocados em HTML, JS público ou Git.
4. Supabase permanece como backend de dados e autenticação. Não criar tabelas, migrations, views, triggers, Edge Functions novas nem executar SQL de produção nesta etapa.
5. Edge Functions, sincronizações Movidesk, alertas e agendamentos existentes no Supabase permanecem onde estão. Não duplicar Cron Triggers na Cloudflare.
6. Vercel fica em paralelo até aprovação final, validação de todas as rotas e plano de retorno. Não remover projeto, domínio ou configuração antecipadamente.

## Controles de consumo

- Uma aplicação Worker/Pages Functions; não criar Workers separados sem necessidade.
- Assets estáticos sempre fora de Functions via _routes.json.
- Nenhum polling novo e nenhuma sincronização executada pela Cloudflare.
- Endpoints de leitura com intervalo obrigatório, limite de linhas e paginação curta.
- Teto interno de 20 subrequisições externas por request, incluindo autenticação, retries e consultas auxiliares.
- Paralelismo máximo 4; retry no máximo uma vez, somente para falha transitória segura.
- Request body geral limitado a 1,2 MB; rotas menores aplicam tetos específicos.
- Rate limits separados por usuário autenticado e rota para conter abuso; o limite rígido de conta Free continua sendo a última barreira.
- Sem KV, Durable Objects, D1, R2 ou filas nesta primeira etapa; evitam-se quotas e componentes adicionais enquanto não forem necessários.
- Sem cache compartilhado de dados pessoais. Só assets estáticos e respostas públicas não sensíveis podem ser cacheados.
- Monitorar requests, CPU, erros 1102, subrequests, egress e consumo Supabase. Suspender chamadas pesadas ao atingir 60% do orçamento diário planejado, revisar alertas em 75% e desligar rotas pesadas em 85%.
- Não habilitar plano pago nem faturamento por uso para resolver limite excedido.

## Etapas obrigatórias

### Etapa A — Preview isolado
- Manter a página em cloudflare-preview/ com dados sintéticos.
- Criar Pages somente após conexão autenticada à conta Cloudflare.
- Aplicar Cloudflare Access antes de divulgar a URL.
- Não conectar service-role, Movidesk, Zenvia, Gmail nem APIs de produção.

### Etapa B — Adaptador API e testes
- Criar adaptador Pages Functions e testes de contrato para métodos, query, body, headers, status e erros.
- Whitelist explícita de rotas. Qualquer endpoint desconhecido retorna 404.
- Excluir /api/diagnostico-env.
- Testar compatibilidade Node, process.env, import dinâmico, crypto e cada handler em Miniflare/Wrangler.
- Nenhuma credencial real necessária nos testes de contrato.

### Etapa C — Portar primeiro rotas pequenas
- Auth/public-config; Movidesk (somente consultas curtas); ticket-manager com lote pequeno, autorização e idempotência; lookups com janelas curtas.
- A rota de escrita ticket-manager só pode ser homologada com ambiente Supabase realmente isolado. O projeto Supabase atualmente conectado é produção ativa; não usar suas tabelas mutáveis como sandbox.

### Etapa D — Reprojetar rotas pesadas
- Comparativos, prévias administrativas, métricas e reconciliação passam por otimização baseada em janelas, agregados já sincronizados ou respostas resumidas.
- Não copiar paginações de 20.000/100.000 registros para Workers Free.
- Provar no teste local subrequests abaixo de 20 e CPU p95 abaixo de 8 ms com fixtures grandes e anonimizadas.
- Rotas não homologadas ficam indisponíveis, sem fallback silencioso que faça varreduras amplas.

### Etapa E — Homologação e corte
- Validar login Google, autorização por setor, leitura, gravações autorizadas, relatórios e anexos.
- Conferir uso real Cloudflare e Supabase durante um período de homologação.
- Fazer cutover de DNS apenas com plano de rollback; manter Vercel acessível para retorno.
- Desativar Vercel somente depois de confirmação de paridade funcional e autorização explícita.

## Situação atual

- Prévia estática sintética preparada em cloudflare-preview/.
- Workflow Validate isolated Cloudflare preview: 4 testes aprovados, 0 falhas.
- Ainda não há Pages Function, adaptador API ou projeto Pages vinculado.
- Conta Cloudflare ainda não foi autenticada/conectada; nenhum deploy realizado.
- Nenhum segredo foi copiado.
- Nenhuma operação foi feita no Supabase, Movidesk, Zenvia ou Gmail.
- PR permanece em rascunho e sem merge.

## Critério de aceite

A Vercel somente será substituída quando todas as rotas necessárias tiverem contrato testado, autorização preservada, teste de carga/CPU, no máximo 20 subrequests por execução, limites de request/body definidos, consumo medido, rollback pronto e validação de negócio aprovada. A homologação não publica nem envia e-mails reais.
