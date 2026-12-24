# Apps Script — integração de e-mail sem anexos

## Escopo vigente (21/12/2026)

Todos os relatórios da Central de Auditoria são entregues exclusivamente no corpo da mensagem, em HTML e texto. **Nenhum relatório deve gerar ou anexar PDF, XLSX ou Excel.**

O Google Apps Script permanece como transporte existente para Gmail, recebendo:
- destinatário já autorizado pelo backend;
- assunto;
- corpo em texto;
- corpo HTML.

O backend não envia `reportData` ao Apps Script, não consulta capacidades de anexos e não depende de propriedades, modelos ou funções de geração de arquivos.

## Operação permitida

- Preservar o `doPost`, autenticação, segredo, URL pública, identidade de execução e permissões atuais.
- Não criar nova implantação nem alterar a implantação vigente para retirar ou habilitar recursos de anexos.
- Não instalar o auxiliar legado `arquem-relatorios-anexos.gs`.
- Não executar `arquemHomologarKeilaSemEnvio()`, `arquemHomologarCSATSemEnvio()` ou rotinas de geração de arquivos como requisito de homologação.
- A validação do transporte de e-mail deve ocorrer separadamente, sem disparar mensagens reais sem autorização explícita.

## Código legado

`arquem-relatorios-anexos.gs` e `central-auditoria-emails-completo.gs` são mantidos no repositório apenas como referências históricas. Contêm implementação legada de PDF/XLSX e não fazem parte do fluxo vigente. Não copiar para o projeto executor, não publicar e não usar como critério de CI ou homologação. Os workflows antigos de instalação, publicação e teste real desses anexos foram removidos desta branch.

## Regras do relatório da Keila

A Keila recebe somente Rastreabilidade da Produção com totais agregados de entradas e saídas e gráfico comparativo no conteúdo do e-mail. Não incluir IDs, nomes, clientes, responsáveis, chamados, movimentações detalhadas, apontamentos ou CSAT.

## Restrições

- Não enviar e-mails de teste sem autorização expressa.
- Não alterar destinatários, segredos, URL, permissões ou implantação do Apps Script.
- Não reativar geração de anexos por configuração, flag ou rotina agendada.
