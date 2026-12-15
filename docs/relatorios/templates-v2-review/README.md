# Pacote de revisão — templates executivos ARQUEM v2

Este diretório contém apenas candidatos versionados no Git para revisão. **Não foi enviado ao Supabase Storage.**

## Arquivos
- `manifest.json`: contrato visual v2, sem dados operacionais, KPIs, nomes, destinatários ou regras de negócio.
- `email/executive-shell.html`: estrutura institucional do corpo do e-mail; o conteúdo do relatório será inserido pelo renderizador existente.

## Identidade visual
Paleta alinhada aos fallbacks já existentes na ponte Apps Script v2:
- Azul institucional: `#082B55`
- Azul secundário: `#124A83`
- Destaque: `#08A6B8`
- Texto: `#26384A`
- Fundo: `#FFFFFF`

## Limites desta revisão
- Não inclui logotipo porque nenhum arquivo oficial de marca foi selecionado para este pacote.
- Não contém dados reais ou sintéticos de relatórios.
- Não substitui os renderizadores PDF/Excel/HTML atuais.
- Não ativa o opt-in v2, não envia e-mail e não altera destinatários, filtros ou cálculos.
- A publicação em `report-templates/v2/` permanece bloqueada até revisão e aprovação explícita.
- Após publicação, v2 deve ser imutável; correções posteriores devem gerar v3.

## Validação de schema
O manifesto segue o contrato de `validateReportTemplateManifest`: schemaVersion 1, templateVersion v2, paleta hexadecimal, shell HTML listado em assets e caminhos relativos seguros.

## Revisão estrutural em 15/12/2026

O manifesto foi recuperado do branch e conferido contra o contrato atual de `validateReportTemplateManifest`:
- JSON válido; `schemaVersion=1` e `templateVersion=v2`.
- Blocos brand, pdf, excel e email presentes.
- Paleta com cinco cores hexadecimais válidas.
- Largura do e-mail dentro do intervalo aceito (480–900).
- Caminho do shell relativo, seguro e listado como `text/html` em assets.
- Sem caminhos de ativos duplicados.
- Shell contém o marcador `{{REPORT_CONTENT}}` para inserção do fragmento renderizado.

Resultado: todas as verificações estruturais executadas nesta revisão passaram.

**Limite:** esta foi uma conferência estática do conteúdo recuperado; não foi uma execução Deno do validador nem uma execução do workflow. O workflow atual não inclui este diretório de documentação em seus filtros de disparo. Portanto, não registrar CI aprovado para este pacote.

Ainda pendente: inspeção visual aprovada, seleção do logotipo oficial, teste de renderização PDF/XLSX consumindo estes tokens e autorização separada para publicar os objetos no Storage privado.

## Histórico da prévia binária anterior

Uma versão anterior e simplificada do gerador foi executada localmente com fixtures sintéticas. Naquela execução, foram verificados PDF de uma página e XLSX com três abas. **Essa evidência se refere somente à versão anterior do gerador** e não valida o redesenho atual baseado na referência visual.

## Revisão de layout após referência visual do dashboard

A prévia simplificada anterior foi considerada insuficiente e não deve ser usada como padrão aprovado. O candidato v2 foi reestruturado para se aproximar da referência enviada:
- página A4 em paisagem;
- cabeçalho azul-marinho com marca ARQUEM tipográfica provisória, título e período;
- quatro cards horizontais de indicadores com variação;
- painéis de participação, evolução mensal e distribuição por área;
- análise executiva, destaques e pontos de atenção/recomendações;
- faixa inferior de plano de ação;
- planilha com painel e gráficos editáveis, além das abas de indicadores e dados;
- shell de e-mail com cabeçalho institucional, período, conteúdo executivo e plano de ação.

**Limitações e pendências obrigatórias:**
1. O logotipo oficial não foi extraído nem incorporado. A marca vetorial tipográfica no PDF é apenas provisória; substituir pelo arquivo oficial aprovado.
2. Os números e nomes no gerador são fixtures de demonstração e não representam dados operacionais.
3. A versão revisada do gerador foi atualizada no repositório, mas ainda precisa de execução técnica e inspeção visual dos novos arquivos antes de qualquer aprovação.
4. O shell HTML está preparado, mas o renderer de e-mail ainda precisa fornecer e sanitizar os marcadores de título, período, conteúdo e plano de ação.
5. Nenhum manifesto ou shell foi publicado no Storage; nenhum envio de e-mail, Drive ou deploy foi realizado.

**Status: candidato de layout revisado; homologação visual e funcional pendente.**

### Revisão técnica adicional do gerador

Na leitura estática posterior foram identificados riscos de corte dos rótulos dos gráficos de rosca nos painéis mais estreitos e incompatibilidade potencial de alguns símbolos com as fontes PDF padrão. O gerador foi ajustado para dimensionar rótulos conforme a largura disponível e usar glifos básicos compatíveis.

**Não foi possível executar o gerador neste ambiente:** a tentativa de obter os arquivos brutos do repositório para execução local falhou por indisponibilidade de resolução de rede. Portanto, os ajustes foram commitados, mas não foram validados por execução. Não apresentar os arquivos como renderizados nem como visualmente aprovados até execução em ambiente com dependências disponíveis.


## Correção de interpretação dos gráficos — 15/12/2026

Foi removida a linha de saldo que era desenhada sobre as barras de entradas e saídas sem eixo secundário identificado. No PDF, o saldo mensal agora é apresentado separadamente como valores textuais; no Excel, o gráfico identifica explicitamente a comparação entre entradas e saídas, enquanto a coluna de saldo está nomeada como diferença. Isso evita sugerir que o saldo compartilha a escala dos volumes de eventos.

Verificações estáticas após a alteração:
- saldoOverlayRemoved: OK
- saldoShownSeparately: OK
- excelChartClarifiesEvents: PENDENTE
- saldoColumnClarified: OK
- noOperationalData: OK

**Limite:** verificações estáticas do código-fonte; o gerador ainda precisa ser executado e os arquivos resultantes inspecionados visualmente. Não houve publicação, envio ou uso de dados operacionais.


Complemento da correção: o título do gráfico Excel foi ajustado para “Evolução mensal — entradas e saídas” e o eixo vertical passou a indicar “Quantidade de eventos”. A checagem estática anterior identificou que esse título ainda não havia sido alterado; a correção foi aplicada em seguida.


### Consumo dos parâmetros de página

O gerador de prévia PDF passou a consumir do manifesto a página A4, a orientação e as quatro margens (em pontos). A alteração alinha a composição da prévia aos parâmetros declarados no contrato visual; permanece pendente executar o gerador e inspecionar o PDF resultante.


### Rechecagem estática consolidada — 15/12/2026

Após os commits de correção, a leitura do gerador atualizado confirmou:
- saldo mensal exibido separadamente das barras: OK;
- lógica anterior de sobreposição do saldo ausente: OK;
- título do gráfico Excel identifica entradas e saídas: OK;
- eixo vertical identifica quantidade de eventos: OK;
- coluna de saldo identificada como diferença e nota explicativa presente: OK;
- fixtures explicitamente marcadas como fictícias/não operacionais: OK;
- três abas esperadas e três gráficos editáveis previstos no round-trip: OK;
- tamanho, orientação e margens do PDF consumidos do manifesto: OK.

**Resultado: 10/10 verificações estáticas passaram.** Isso não substitui a execução do script, a geração dos arquivos PDF/XLSX, a conferência de páginas/abas e gráficos no arquivo final, nem a inspeção visual. Nenhuma evidência de renderização nova foi produzida nesta etapa.


### Refinamento do corpo do e-mail — 15/12/2026

O shell HTML de revisão foi refinado para uma apresentação executiva mais limpa e compatível com clientes de e-mail:
- cabeçalho institucional ARQUEM com título e período em destaque;
- estrutura baseada em tabelas e estilos inline, com largura fluida e limite visual de 760 px;
- preheader oculto para melhorar a prévia da mensagem na caixa de entrada;
- área central reservada ao conteúdo executivo produzido pelo renderer;
- faixa de plano de ação e rodapé institucional;
- cores alinhadas ao manifesto v2.

**Escopo desta alteração:** somente o HTML candidato em `docs/relatorios/templates-v2-review/email/`. Nenhuma alteração foi feita no fluxo de envio, no renderer de produção, nos destinatários, nos agendamentos ou nos anexos. O marcador `{{REPORT_CONTENT}}` continua exigindo conteúdo já escapado e sanitizado pelo renderer.

**Validação pendente:** renderização em Gmail e Outlook, teste com conteúdo sintético identificado como não operacional e inspeção visual em desktop/mobile. Não houve envio de e-mail nem publicação do template.


### Ajuste responsivo do e-mail — 15/12/2026

O shell e a prévia sintética receberam regras para telas estreitas:
- cards de indicadores passam a ocupar uma coluna em viewport de até 600 px;
- cabeçalho reorganiza marca e título verticalmente;
- margens internas são reduzidas para preservar a área útil;
- o layout de desktop e o fallback de tabelas para Outlook permanecem definidos.

Verificação estática do shell e da prévia: **10/10 itens** (media query mobile, classes de empilhamento, quatro cards marcados, conteúdo sintético identificado, marcadores preenchidos, ausência de scripts e de ativos externos).

**Limite:** a inspeção visual em navegador não foi concluída nesta etapa. A sessão de navegador automatizada não iniciou porque o saldo da ferramenta de navegação está zerado. Portanto, não declarar compatibilidade visual confirmada em Gmail/Outlook. A próxima validação deve abrir a prévia em Gmail/Outlook ou em navegador com viewport desktop e mobile.


### Validação local sem serviço pago

Foi incluído `email/validate-preview.py`, validador estrutural executável localmente com Python padrão (sem dependências e sem acesso à rede):

```bash
cd docs/relatorios/templates-v2-review/email
python validate-preview.py
```

O script verifica estrutura HTML, identificação dos dados sintéticos, quatro cards, regras mobile, cabeçalho responsivo, marcadores pendentes, scripts, ativos externos, fallback Outlook e plano de ação. Na revisão do conteúdo da branch, os mesmos 11 critérios foram conferidos e **11/11 passaram**. Essa conferência do conteúdo versionado não equivale a executar o script no computador do usuário nem a renderizar em clientes de e-mail.


### Revisão de prontidão da integração

A revisão estática do dispatcher identificou que os pontos de chamada atuais ainda não passam o parâmetro opcional `templateV2`; o consumidor Apps Script de `templateTokensV2` já existe para PDF, Excel e HTML executivo, mas ainda não recebe tokens do dispatcher. O HTML explícito legado continua sendo enviado, e o manifesto privado ainda não é carregado pelo dispatcher. Por isso, V2 permanece como candidato documentado e **não deve ser ativado** até concluir o contrato do Apps Script, a integração do renderer e os testes de ponta a ponta.

Detalhes, evidências e sequência segura: [INTEGRATION-READINESS.md](./INTEGRATION-READINESS.md).
