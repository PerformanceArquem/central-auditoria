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

## Prévia binária local — preparação do teste

Foi adicionado `render-preview.py`, acompanhado de `requirements-preview.txt`, para gerar PDF e XLSX localmente a partir do manifesto e de fixtures fictícias. O script prevê:
- PDF com cabeçalho institucional, cards, tabela de áreas e matriz de riscos.
- XLSX com painel executivo, matriz de riscos, aba de dados e gráfico.
- Reabertura do XLSX e checagem de abas/gráfico.
- Identificação explícita de dados fictícios e não operacionais.

A revisão estática confirmou que o script referencia os tokens do manifesto, usa fixtures sintéticas e declara as dependências necessárias.

**Estado: script preparado, ainda não executado.** Não declarar PDF/XLSX gerados ou visualmente aprovados até execução real e inspeção dos arquivos. O script não acessa rede, Google Services, Storage ou e-mail.

## Execução local da prévia — 15/12/2026

A geração local com dependências disponíveis foi concluída usando o manifesto v2 e fixtures sintéticas equivalentes ao gerador versionado. Os binários foram reabertos e verificados:
- PDF: 1 página A4, texto extraível, cards e tabelas presentes.
- XLSX: 3 abas conforme o manifesto (`Painel Executivo`, `Indicadores`, `Dados`), 1 gráfico no painel, filtros e congelamento de painéis.
- Exportação de conferência do XLSX para PDF: 3 páginas, uma por aba, com ajuste de largura para impressão.

A inspeção visual identificou e corrigiu dois pontos no gerador: alinhamento do nome da aba de indicadores com o manifesto e configuração de impressão em uma página de largura para cada aba. A segunda renderização ficou consistente: painel completo com quatro cards e gráfico; matriz de indicadores legível; aba de dados separada.

**Limite da validação:** esta é uma prévia técnica com dados fictícios, não uma homologação do relatório operacional. O PDF/XLSX não foram enviados ao Storage, Drive ou e-mail. A execução foi local e isolada; a validação de CI do repositório ainda precisa ocorrer separadamente.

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
