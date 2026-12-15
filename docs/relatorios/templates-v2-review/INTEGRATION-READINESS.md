# Revisão de prontidão da integração — Templates V2

Data da revisão: 15/12/2026  
Branch: `feat/supabase-report-templates-v2`  
Escopo: leitura estática do fluxo `audit-email-dispatch`; nenhuma alteração no dispatcher, no Apps Script, nos destinatários ou nos agendamentos.

## Resultado

**A integração operacional V2 ainda não está pronta para ativação.** Os módulos de manifesto, tokens, adaptadores e packet estão preparados como contratos isolados, mas não existe evidência suficiente de que o fluxo de envio atual consuma o template V2 de ponta a ponta.

## Constatações verificadas

1. **O parâmetro opcional não chega aos chamadores atuais.** A função `sendMail` declara `templateV2?`, mas os pontos de chamada encontrados no dispatcher não passam esse argumento. Portanto, o caminho `withReportTemplateTokens(...)` permanece inativo no fluxo atual.
2. **O HTML enviado continua sendo o HTML legado.** O `cleanHtml` é formado a partir de `reportEmailHtml` ou do fallback corporativo. A função `wrapExecutiveEmailHtml` não aparece conectada ao caminho de envio.
3. **O pacote não comprova consumo no Apps Script.** No modo opt-in, os tokens são anexados a `reportData` e encaminhados no objeto `reportData`, mas não foi verificado um consumidor Apps Script que leia `templateTokensV2`.
4. **O manifesto não é carregado em runtime.** `loadReportTemplateContext` exige um fetcher autenticado injetado. A leitura do dispatcher não encontrou composição desse contexto nem carregamento do bucket privado.
5. **Os adaptadores PDF/Excel são contratos de estilo.** Eles mapeiam cores, fontes e espaçamentos; não substituem os geradores atuais nem provam que o Apps Script aplica os tokens.
6. **A prévia HTML em documentação é candidata visual.** O shell e a prévia sintética no repositório não são buscados pelo dispatcher e não devem ser tratados como template publicado ou ativo.

## Riscos se ativado agora

- Tokens poderiam chegar ao Apps Script sem serem interpretados.
- O corpo HTML poderia continuar no layout anterior enquanto o packet de anexos carregasse metadados V2, criando divergência visual.
- A ausência de manifesto/contexto autenticado poderia causar falha caso o opt-in fosse ligado sem provisionamento.
- A homologação estrutural do HTML não comprova renderização final de PDF, XLSX, Gmail ou Outlook.

## Plano seguro antes de ativar

1. Preservar o contrato Apps Script existente e ampliar testes de regressão para `templateTokensV2` em PDF, Excel e HTML, incluindo valores inválidos e ausência de tokens.
2. Injetar carregamento do manifesto versionado com fetcher autenticado no servidor; validar versão, MIME, tamanho e caminhos permitidos.
3. Fazer os chamadores aprovados passarem contexto V2 para `sendMail`, mantendo a flag desativada por padrão e sem habilitar Storage até configuração segura.
4. Definir como o shell de e-mail aprovado será consumido: atualmente o Apps Script preserva o HTML explícito recebido; para aplicar o shell candidato, o backend deve passar HTML já renderizado/sanitizado ou optar explicitamente pela geração executiva Apps Script. Não aceitar HTML arbitrário nos marcadores.
5. Criar testes de contrato de ponta a ponta para pacote completo (HTML + PDF + XLSX), fallback legado, manifesto indisponível, versão divergente, flag desativada e equivalência visual.
6. Ampliar testes automatizados locais para executar os trechos puros de renderização com mocks, verificar estilos resultantes e proteger contra regressões; não invocar serviços Google.
7. Executar prévias oficiais sem envio somente em ambiente isolado autorizado; conferir PDF/XLSX e renderizar e-mail em clientes desktop/mobile.
8. Só depois de aprovação explícita, habilitar opt-in em homologação. Produção, cron e envio permanecem fora desta revisão.

## Guardrails mantidos

- Nenhum e-mail foi enviado.
- Nenhum template foi publicado no Storage.
- Nenhuma credencial, secret ou configuração de produção foi lida ou alterada nesta revisão.
- Nenhum deploy, merge ou alteração de agendamento foi realizado.
- A branch de trabalho permanece `feat/supabase-report-templates-v2`.
