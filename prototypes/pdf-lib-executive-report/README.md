# Protótipo isolado — PDF executivo ARQUEM com pdf-lib

**Status:** experimento técnico; não integrado ao fluxo operacional.

## Objetivo
Validar um motor PDF que permita cards com cantos arredondados e paginação dinâmica, mantendo A4 paisagem e identidade institucional ARQUEM.

## Segurança e escopo
- Dados de teste são fictícios e marcados como **DADOS FICTÍCIOS — NÃO OPERACIONAL**.
- Não lê Supabase, Storage, Gmail, Drive ou dados de clientes.
- Não envia e-mails, não grava arquivos no Storage e não faz deploy.
- Não substitui o Apps Script nem altera a flag `REPORT_TEMPLATE_V2_ENABLED`.
- Dependência fixada em `npm:pdf-lib@1.17.1`.

## Arquivos
- `supabase/functions/_shared/report-pdf-prototype.ts`: renderer isolado com cards arredondados e paginação.
- `tests/report-pdf-prototype.test.ts`: teste estrutural de assinatura PDF, dimensões A4 paisagem e quebra de página.

## Execução local
No ambiente com Deno e acesso à dependência npm:
```sh
deno test --allow-read tests/report-pdf-prototype.test.ts
```

## Critérios antes de qualquer integração
1. Executar o teste em CI e gerar um PDF de amostra com dados sintéticos.
2. Abrir o PDF e validar visualmente tipografia, alinhamento, quebras, cards, rodapé e numeração.
3. Comparar com o manifesto V2 real e com o PDF atual.
4. Verificar compatibilidade, memória e tamanho no runtime Edge.
5. Só propor integração após aprovação explícita; não habilitar V2 nem fazer deploy nesta etapa.

## Limitações conhecidas
O protótipo inicial cobre cabeçalho, indicadores, texto seccionado, cantos arredondados e numeração. Ainda não reproduz tabelas complexas, gráficos, matriz de riscos, plano de ação ou todas as regras de conteúdo do relatório executivo aprovado. Não deve ser usado para relatórios reais.
