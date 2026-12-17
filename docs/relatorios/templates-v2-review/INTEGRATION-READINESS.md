# Revisão de prontidão da integração — Templates V2

Data da revisão: 15/12/2026  
Branch: `feat/supabase-report-templates-v2`  
Escopo: leitura estática do dispatcher e dos contratos Apps Script; testes locais adicionados sem executar serviços Google.

## Resultado

**A integração operacional V2 ainda não está pronta para ativação.** O Apps Script já contém consumidores dos tokens V2 para os renderizadores de PDF, Excel e HTML executivo. O bloqueio está na passagem dos tokens pelo dispatcher, no carregamento do manifesto e na homologação isolada do fluxo completo.

## Evolução do corpo de e-mail — V3 (HTML-only)

Foi adicionada a função isolada `arquemEmailHtmlExecutivoV3_(packet)` em `apps-script/arquem-relatorios-anexos.gs`.

- Cabeçalho institucional ARQUEM e período analisado.
- Cards de indicadores com os valores já presentes em `metrics`.
- Seções opcionais para comparação, desempenho por fila, movimentação da Produção, matriz de riscos, chamados prioritários, análise gerencial, recomendações e plano de ação.
- Seções são exibidas somente quando os respectivos dados existem no pacote; não calcula nem inventa métricas ausentes.
- Não cria botões, links, PDF, Excel ou anexos.
- Mantém a função V2 intacta como fallback durante a homologação.
- Foram acrescentados testes isolados para conteúdo V3, escape HTML, ausência de anexos e omissão de seções sem dados.

**Estado:** renderer V3 adicionado à branch de revisão, mas ainda não conectado ao dispatcher nem ao fluxo Apps Script de envio. Os novos testes ainda aguardam execução no CI. Nenhum e-mail foi enviado; não houve deploy, publicação, merge, ativação ou alteração de agendamento.

## Constatações verificadas

1. **O parâmetro opcional não chega aos chamadores atuais.** A função `sendMail` declara `templateV2?`, mas os pontos de chamada encontrados no dispatcher não passam esse argumento. Portanto, o caminho `withReportTemplateTokens(...)` permanece inativo no fluxo atual.
2. **O HTML enviado continua sendo o HTML legado do backend.** O dispatcher envia `reportEmailHtml` ou o fallback corporativo. No Apps Script, `arquemPrepararHtmlEmail_` preserva o HTML explícito; somente gera o HTML executivo quando o campo `html` não é informado.
3. **O consumidor Apps Script V2 existe.** `apps-script/arquem-relatorios-template-v2.gs` lê `packet.templateTokensV2`, valida cores, fontes e dimensões e devolve estilos limitados. `apps-script/arquem-relatorios-anexos.gs` consulta esse adaptador em `arquemAddExecutivePdfOverview_`, `arquemAddExecutiveExcelDashboard_` e `arquemEmailHtmlExecutivo_`. Os tokens, porém, ainda não chegam pelo caminho normal do dispatcher.
4. **O manifesto não é carregado em runtime pelo dispatcher.** `loadReportTemplateContext` exige um fetcher autenticado injetado. A leitura do dispatcher não encontrou composição desse contexto nem carregamento do bucket privado.
5. **O shell HTML em documentação é candidato visual, não template ativo.** O shell e a prévia sintética não são buscados pelo dispatcher. O HTML explícito enviado atualmente também impede que o Apps Script gere seu HTML executivo com tokens.
6. **Há testes automatizados da ponte V2.** `apps-script/tests/report-template-v2-bridge.test.cjs` verifica o mapeamento dos tokens, fallback legado, limites contra valores CSS inseguros, presença do adaptador nos três renderizadores e parsing do código sem executar APIs Google. Nesta etapa, o teste foi ampliado com execução isolada em VM dos três renderizadores: HTML executivo (cores/largura/tipografia, escape de conteúdo, rejeição de link JavaScript e fallback legado), PDF (cores, fonte e preenchimento de cartões via mock de DocumentApp) e Excel (preenchimentos e fonte via mock de SpreadsheetApp). Os testes foram atualizados no GitHub, mas não foram executados neste ambiente; a leitura do conteúdo no branch confirma apenas a presença das novas verificações.

## Situação da validação automatizada

- Workflow `Validate report template manifest` (run `49610090199`): concluído com sucesso.
- Deno: 25 aprovados, 0 falhas.
- `deno check` do `audit-email-dispatch/index.ts`: aprovado.
- Apps Script bridge: 9 aprovados, 0 falhas.
- A verificação separada `Workers Builds: central-auditoria` falhou antes de criar preview: o gatilho de Workers executou `npx wrangler preview`, mas o `wrangler.toml` não contém o bloco `previews`. Isso não invalida a suíte acima e não representa deploy de Pages nem publicação em produção. Não foi alterada a configuração de build/deploy.

## Riscos se ativado agora

- Os anexos continuariam no tema legado porque o dispatcher não fornece `templateTokensV2`.
- O corpo do e-mail pode manter o HTML legado do backend enquanto anexos usam estilos diferentes, caso apenas os tokens sejam ligados.
- A ausência de manifesto/contexto autenticado pode causar falha caso o opt-in seja ligado sem provisionamento.
- A homologação estrutural e os testes isolados não comprovam a geração final dos arquivos PDF/XLSX nem a renderização real em Gmail/Outlook.

## Plano seguro antes de ativar

1. Ampliar os testes locais de PDF/XLSX com mocks controlados, verificando os estilos efetivamente aplicados, sem invocar Drive, Docs, Sheets, Gmail ou MailApp.
2. Injetar carregamento do manifesto versionado com fetcher autenticado no servidor; validar versão, MIME, tamanho e caminhos permitidos.
3. Fazer os chamadores aprovados passarem contexto V2 para `sendMail`, mantendo a flag desativada por padrão e sem habilitar Storage até configuração segura.
4. Definir como o shell aprovado será consumido: o backend deverá enviar HTML já renderizado e sanitizado ou optar explicitamente pela geração executiva Apps Script. Não aceitar HTML arbitrário nos marcadores.
5. Criar testes de contrato ponta a ponta para HTML + PDF + XLSX, fallback legado, manifesto indisponível, versão divergente, flag desativada e equivalência visual.
6. Executar prévias oficiais sem envio somente em ambiente isolado autorizado; conferir PDF/XLSX e renderizar e-mail em clientes desktop/mobile.
7. Só depois de aprovação explícita, habilitar opt-in em homologação. Produção, cron e envio permanecem fora desta revisão.

## Guardrails mantidos

- Nenhum e-mail foi enviado.
- Nenhum template foi publicado no Storage.
- Nenhuma credencial, secret ou configuração de produção foi lida ou alterada nesta revisão.
- Nenhum deploy, merge ou alteração de agendamento foi realizado.
- A branch de trabalho permanece `feat/supabase-report-templates-v2`.
