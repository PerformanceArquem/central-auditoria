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
