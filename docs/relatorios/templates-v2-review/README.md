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
