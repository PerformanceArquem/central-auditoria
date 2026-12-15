# Modelos executivos ARQUEM no Supabase — versão 2

## Objetivo

Preparar uma fonte versionada para os elementos visuais dos relatórios executivos da Central de Auditoria, sem substituir os modelos atuais do Google Drive e sem alterar o fluxo de envio.

Esta etapa é exclusivamente de código/documentação. Não cria bucket, não grava no Supabase, não lê Google Drive, não executa Apps Script, não envia e-mail e não publica/deploya.

## Estado de origem

- Projeto Supabase confirmado pelo usuário: `supabase-celeste-curtain`.
- O Storage consultado não possui buckets cadastrados.
- O Apps Script atual usa `ARQUEM_PAPEL_TIMBRADO_DOC_ID` para obter o Google Docs timbrado.
- A geração atual de PDF cria/copia documentos via `DriveApp` e `DocumentApp`.
- A geração atual de XLSX usa `SpreadsheetApp`.
- O HTML executivo do e-mail é montado em `arquemEmailHtmlExecutivo_`.
- O fluxo de envio e a autenticação existentes não fazem parte desta migração.

## Decisão de arquitetura para a primeira versão

O Supabase Storage será o repositório privado e versionado dos ativos e da configuração visual. Não se deve tratar um HTML armazenado como se fosse automaticamente um PDF ou uma planilha.

A primeira entrega usa um manifesto JSON independente de plataforma, com tokens de identidade visual e referências a ativos. Os renderizadores existentes continuam responsáveis pela composição dos documentos:

- PDF: o renderizador atual aplica os tokens visuais ao documento; a migração inicial não troca o mecanismo de exportação.
- Excel: o renderizador atual aplica os tokens visuais às abas, cards, tabelas e gráficos.
- E-mail: o HTML executivo consome os mesmos tokens e ativos compatíveis com e-mail.
- A geração de arquivos permanece separada da leitura do manifesto.

Isso permite migrar a identidade visual primeiro, mantendo a geração e o envio atuais intactos. Uma eventual migração do mecanismo de PDF/Excel será uma fase posterior, com avaliação técnica própria.

## Estrutura lógica proposta no Storage

Bucket privado: `report-templates`.

Objetos versionados:

```text
report-templates/
  v2/
    manifest.json
    assets/
      arquem-logo.png
      arquem-mark.png
    email/
      executive-shell.html
    schemas/
      report-packet.schema.json
  preview/
    README.txt
```

- `v2/` é imutável depois de aprovada.
- `preview/` recebe somente candidatos ainda não aprovados.
- Não sobrescrever uma versão publicada; criar `v3/` para mudanças futuras.
- Não armazenar segredos, tokens, dados de chamados ou relatórios operacionais nos templates.
- Não tornar o bucket público. A leitura deve ocorrer por backend autorizado ou URL assinada de curta duração; nunca embutir chave `service_role` em Apps Script, frontend ou repositório.

## Manifesto visual (contrato inicial)

O manifesto deverá conter, no mínimo:

- `schemaVersion`: versão do contrato.
- `templateVersion`: versão visual imutável.
- `brand`: nome institucional, paleta, tipografia de fallback e regras de espaçamento.
- `pdf`: tamanhos de título, cabeçalhos, cards, tabelas, rodapé e margens.
- `excel`: cores, fontes, dimensões de cards, estilos de cabeçalho e formatação numérica.
- `email`: largura máxima, cores, tipografia segura, espaçamentos e referência ao shell HTML.
- `assets`: caminhos relativos e tipos MIME esperados.

O contrato não deve carregar KPIs, dados reais, nomes de colaboradores, destinatários, regras de negócio ou valores operacionais. Esses continuam vindo do pacote de relatório validado.

## Integração planejada

1. Criar um leitor isolado de manifesto, com versão explicitamente configurada. (implementado; leitura exercitada apenas com Storage mockado.)
2. Validar schema, versão, tamanho máximo, MIME type e caminhos permitidos. (implementado e coberto por testes unitários.)
3. Converter o manifesto validado em tokens puros compartilhados por PDF, Excel e e-mail. (implementado.)
4. Mapear os tokens para contratos de estilo dos renderizadores PDF, Excel e e-mail por adaptadores puros. (implementado e testado com fixtures.)
5. Preparar uma ponte Apps Script V8 que consome `templateTokensV2` opcionalmente e preserva o tema legado quando ausente. (implementada; teste estático/VM, sem Google Services.)
6. Manter fallback para o modelo atual enquanto a nova versão não estiver validada.
7. Compor manifesto, tokens e contratos por meio de `report-template-provider.ts`, com fetcher injetado e mockado nos testes. (implementado; ainda não conectado ao dispatcher nem ao Storage real.)
8. Expor capacidade de template v2 somente quando leitura, schema e renderização passarem nos testes.
9. Nunca ativar automaticamente a versão nova em produção.

## Segurança e isolamento

- Homologação usa somente fixtures sintéticas e mocks.
- Não executar Apps Script contra Google Services reais nesta fase.
- Não executar chamadas de escrita no projeto Supabase confirmado.
- Não criar bucket/política/tabela/migration até revisão do contrato e aprovação específica.
- Não chamar `MailApp`, `GmailApp`, `DriveApp`, `DocumentApp` ou `SpreadsheetApp` em testes automatizados.
- Não alterar propriedades de produção, deploys, configurações do Cloudflare/Vercel ou PRs anteriores.
- O bucket será privado e deverá ter políticas mínimas de leitura; upload será restrito a processo administrativo autorizado.
- O manifesto e ativos serão públicos apenas no sentido de conteúdo institucional, nunca via bucket público por conveniência.

## Plano de validação

### Testes unitários (sem serviços externos)
- Manifesto válido e versões suportadas.
- Mapeamento consistente da paleta e tipografia para os contratos de PDF, Excel e e-mail.
- Normalização de fonte, espaçamento e largura do e-mail.
- Garantia de que a conversão de tokens não altera o manifesto de entrada.
- JSON inválido, schema inválido e campos obrigatórios ausentes.
- Bloqueio de caminho traversal, URLs externas e referências fora de `v2/`.
- MIME types inesperados e ativos ausentes.
- Limites de tamanho e fallback seguro.
- Consistência dos tokens entre PDF, Excel e e-mail.
- Renderização com dados sintéticos para diário, semanal, mensal e anual.
- Áreas variadas sem nomes ou métricas inventados.
- E-mail HTML gerado, sem chamada de envio.
- Contratos de estilo PDF/Excel e shell HTML de e-mail derivados dos mesmos tokens.
- Valores de estilo inválidos limitados/rejeitados no shell de e-mail.

### Homologação posterior
- Criar bucket privado após aprovação do contrato.
- Subir ativos institucionais aprovados em `v2/`.
- Testar leitura com credencial de escopo mínimo em ambiente isolado.
- Conferir PDF e XLSX gerados visualmente.
- Comparar o HTML do e-mail com o PDF/Excel.
- Só então propor ativação controlada, com rollback para versão anterior.


## Adaptadores de renderização — etapa simulada

Foram adicionados:
- `report-template-renderer-adapters.ts`: converte os tokens validados em contratos de estilo para PDF, Excel e e-mail; também fornece um shell HTML de e-mail com largura, fonte, espaçamento e paleta compartilhados.
- `report-template-renderer-adapters.test.ts`: valida consistência de cores e tipografia entre PDF/Excel e a composição do shell de e-mail, incluindo limites para valores de estilo inseguros.
- O workflow de CI executa os testes Deno do manifesto, tokens e adaptadores, além do teste Node da ponte Apps Script sem Google Services.
- O teste Node valida mapeamento de tokens, fallback legado, limites contra CSS inseguro, conexão dos três renderizadores e sintaxe do arquivo Apps Script.

Foi adicionada uma ponte compatível com Apps Script V8 em `apps-script/arquem-relatorios-template-v2.gs`. Os renderizadores existentes (`arquemAddExecutivePdfOverview_`, `arquemAddExecutiveExcelDashboard_` e `arquemEmailHtmlExecutivo_`) agora consultam essa ponte e aplicam os tokens quando o pacote recebe `templateTokensV2`. Se a propriedade estiver ausente, o tema legado é preservado. A ponte é pura, limita cores, fontes e dimensões e não chama APIs Google.

A entrega do objeto `templateTokensV2` pelo backend/fluxo de relatório ainda não foi ligada. Portanto, os renderizadores estão preparados para consumir v2, mas o fluxo atual continua no tema legado até uma etapa futura de integração e aprovação. O shell HTML isolado recebe um fragmento já sanitizado; não substitui nem envia o corpo de e-mail por conta própria.

Nenhum PDF/XLSX foi gerado, nenhum serviço Google foi chamado, nenhum e-mail foi enviado e o Storage real continua sem bucket.

## Estado dos testes automatizados

No commit `37fa8267870c2ec1ec17cdbec424f295878990a0`, o workflow Deno executou com sucesso: 13 testes passaram e nenhum falhou (7 manifesto, 3 tokens e 3 adaptadores). A nova suíte Node para a ponte Apps Script foi adicionada, mas ainda aguarda execução confirmada do CI no HEAD atual. Os testes usam fixtures sintéticas e mocks; não houve acesso ao Storage real nem geração/inspeção de PDF ou XLSX.

## Critérios de conclusão

A migração visual só será considerada homologada quando todos os testes automatizados passarem, os anexos forem inspecionados visualmente em ambiente isolado e o corpo do e-mail estiver consistente. A existência do manifesto ou do bucket, isoladamente, não significa que a homologação foi concluída.

## Fora de escopo

- Substituir ou editar a pasta de modelos atual no Google Drive.
- Alterar `ARQUEM_PAPEL_TIMBRADO_DOC_ID` em projeto publicado.
- Modificar `doPost`, autenticação, destinatários, agendamento ou rotina de envio.
- Migrar dados operacionais para Storage.
- Criar ou alterar schema do banco.
- Fazer merge, deploy ou ativação de produção.


## Composição do contexto v2 — etapa simulada

Foi adicionado `report-template-provider.ts`, uma função pura de composição assíncrona que recebe explicitamente um fetcher autenticado, carrega o manifesto com versão e tamanho limitados, deriva os tokens e monta os contratos de estilo para os renderizadores. O módulo não lê variáveis de ambiente, não mantém credenciais, não chama Google APIs e não envia mensagens.

A suíte `report-template-provider.test.ts` cobre a composição com fetcher mockado e a rejeição de versão divergente. O workflow foi atualizado no commit `8e1001724b91189b8f457cb81b57c43d801e3f09` para executar os testes Deno do manifesto, tokens, adaptadores e provider, além da suíte Node da ponte Apps Script.

**Estado da execução:** ainda não foi possível confirmar uma execução Actions para esse commit. O status combinado mostra somente o check Vercel já conhecido como bloqueado; não há resultado de CI novo que permita declarar a suíte aprovada. Não contornar nem alterar o Vercel.

O provider ainda não está conectado ao dispatcher `audit-email-dispatch`, não injeta `templateTokensV2` no pacote enviado ao Apps Script e não acessa o Storage real. Essa integração continua bloqueada até existir um mecanismo de autenticação/escopo mínimo aprovado e um ambiente de homologação sem serviços de produção. Nenhum teste Apps Script foi executado em conta Google.


## Entrega simulada dos tokens ao pacote — etapa concluída

Foi criado `report-template-packet.ts` como adaptador opt-in entre o contexto validado pelo provider e o pacote de relatório. Com a opção desabilitada, devolve a mesma referência do pacote legado, sem alteração. Com a opção habilitada, cria uma cópia superficial e acrescenta somente `templateTokensV2`; os campos de negócio existentes permanecem com os mesmos valores/referências. O adaptador rejeita pacotes que já contenham tokens para não sobrescrever silenciosamente uma configuração anterior.

A suíte `report-template-packet.test.ts` cobre:
- modo legado desabilitado e preservação da referência original;
- modo habilitado e preservação dos campos de negócio;
- ausência de mutação no pacote de entrada;
- rejeição de tokens preexistentes.

O workflow agora inclui provider e packet adapter nos gatilhos de push e pull request e executa ambas as suítes Deno, além do teste Node da ponte Apps Script. Execução Actions `49593813102` concluída com sucesso; o job isolado passou, incluindo os passos Deno e Node. A alteração seguinte no workflow apenas alinhou os caminhos de disparo para pull requests.

**Limite deliberado:** esse adaptador ainda não foi ligado ao dispatcher `index.ts` nem ao envio Apps Script. Não carregamos Storage real, não lemos secrets, não alteramos autenticação, destinatários, filtros, cálculos, agenda, anexos ou envio. O fluxo operacional permanece exatamente no tema legado até aprovação de um ambiente isolado e integração end-to-end. A falha de status Vercel continua externa/pré-existente e não foi contornada.


## Dispatcher — ponto de integração opt-in (sem I/O)

Foi adicionada uma extensão opcional à assinatura interna de `sendMail` em `audit-email-dispatch/index.ts`. O parâmetro final `templateV2` é desabilitado por omissão e só acrescenta tokens se o chamador fornecer explicitamente `enabled: true` e um `ReportTemplateContext` previamente validado. O contexto é passado por injeção; o dispatcher não carrega manifesto, não consulta Storage e não lê credenciais para esta funcionalidade.

O pacote enriquecido passa pelo mesmo `corporatePacket`, verificação de conteúdo, validações de anexos e envio já existentes. A transformação adiciona apenas `templateTokensV2`; não altera destinatários, filtros, cálculos, períodos, reserva de disparo, autenticação ou agenda. Todos os chamadores existentes continuam sem o sexto argumento e, portanto, seguem o caminho legado.

O workflow foi ampliado para observar alterações no dispatcher e executar `deno check` sobre `index.ts`, além das suítes isoladas Deno e Node. **A execução desse novo type-check ainda não foi confirmada.** O único status combinado consultado continua exibindo o check Vercel bloqueado, sem evidência de falha no código novo.

Não há carregamento real de Storage nem ativação por variável de ambiente. A integração operacional permanece desabilitada até testes end-to-end em ambiente isolado, incluindo verificação de que o Apps Script recebe e aplica os tokens sem alterar o comportamento legado.


## Pipeline visual simulado — etapa de cobertura integrada

Foi adicionada a suíte `report-template-rendering-pipeline.test.ts` para percorrer, com manifesto e fetcher simulados, a sequência provider → packet adapter → contratos PDF/Excel/e-mail. A suíte verifica a identidade visual comum, largura e cores do shell HTML, além da preservação dos dados de negócio e do retorno exato ao modo legado quando o opt-in está desligado.

O workflow inclui o novo teste nos gatilhos de push/pull request e no comando Deno. Commit do teste: `877bd096e4512fb941934f91636e3bf0132ef796`; commit do workflow: `87f53c04f6b307f9b992ef9a580a87b4e376e65d`.

**CI deste novo teste:** ainda sem execução confirmada para o commit do workflow no momento desta atualização. Não declarar esta etapa aprovada até o Actions concluir.

A suíte valida contratos de estilo em memória; não cria PDF/XLSX binários, não executa DocumentApp/SpreadsheetApp, não acessa Drive, Storage ou Gmail. A homologação visual real continua pendente.


## Correção do workflow e execução da suíte integrada

Na revisão do workflow, foi identificada uma falha de configuração: o caminho do teste integrado havia sido concatenado incorretamente em uma entrada de `pull_request`, e o comando `deno test` não incluía o arquivo `report-template-rendering-pipeline.test.ts`. Assim, a execução anterior `49594784270` **não deve ser interpretada como aprovação da suíte integrada**; ela aprovou apenas os passos que estavam efetivamente configurados.

A configuração foi corrigida no commit `36d409eb3facdad12a0baa12822831247856c05d`, incluindo o teste nos gatilhos e no comando Deno. A primeira execução completa (`49595042502`) encontrou um erro de tipagem no próprio teste (campo opcional inferido como `unknown`). O teste foi corrigido no commit `c953f83b6cac83b3af1de3335bcda7d4e63e7cef`.

A execução `49595177756` terminou com sucesso: a suíte Deno — agora incluindo o pipeline integrado — passou, o `deno check` do dispatcher passou e o teste Node da ponte Apps Script passou. Isso valida contratos e integração simulada, **não** a geração binária ou inspeção visual de PDF/XLSX.

A homologação dos arquivos finais continua condicionada a um renderizador executável fora dos Google Services reais ou a um projeto Google de teste isolado, com Drive/Docs/Sheets próprios e formalmente autorizado. Não executar o Apps Script atual com a conta corporativa enquanto essa separação não existir.


## Prévia binária isolada — PDF e XLSX

Em 15/12/2026 foi realizada uma prova local de renderização, sem Apps Script e sem Google Services, usando somente dados sintéticos:

- PDF criado com ReportLab: arquivo válido, uma página, texto extraível e inspeção visual da composição institucional (título, cards, tabela, cores e recomendações).
- XLSX criado com openpyxl: arquivo ZIP/XLSX válido, abas `Painel Executivo` e `Dados de teste`, estilos institucionais e um gráfico de rosca; a estrutura e os estilos foram reabertos e verificados.
- Valores da fixture: 12 registros fictícios, 8 entradas e 4 saídas. Nenhum valor representa a operação real.
- Arquivos temporários foram gerados apenas no ambiente de execução isolado e não foram enviados ao Drive, Storage ou repositório.

**Limite desta prova:** ela demonstra que é possível produzir e inspecionar PDF/XLSX binários localmente, sem Google. Não é ainda um teste de ponta a ponta do Apps Script nem prova que os adaptadores atuais já alimentam esses renderizadores locais. A próxima evolução técnica deve transformar essa prova em um teste automatizado versionado, consumindo os tokens e contratos do provider, com fixtures sintéticas e validação dos binários.

## Descoberta do ambiente de nuvem

Em 15/12/2026, consultas somente leitura confirmaram:

- Supabase `supabase-celeste-curtain` (`dvaaicqajlppuigeyejr`) está `ACTIVE_HEALTHY`; a tabela `storage.buckets` não possui buckets.
- Existe Pages `central-auditoria-homologacao` com hostname `central-auditoria-homologacao.pages.dev`, previews para branches `feat/*` e `homologacao/*`, e deployments de produção desabilitados.
- A configuração de Preview do Pages atualmente referencia outro projeto Supabase. Nenhuma variável foi alterada; a divergência precisa ser confirmada antes de conectar ao projeto `supabase-celeste-curtain`.
- A última tentativa de Preview associada ao commit de documentação foi ignorada pelo filtro `path_config`; não houve novo deploy por esse commit.
- Existe Worker `central-auditoria`; sua arquitetura foi consultada em modo somente leitura. Não foi alterado e não se deve presumir que esteja conectado ao projeto Supabase escolhido.

A arquitetura e o plano de implantação segura estão em `docs/relatorios/SUPABASE-CLOUDFLARE-PRIVATE-TEMPLATES-ARCHITECTURE.md`.

**Nenhum bucket, política, segredo, Function, configuração Cloudflare ou recurso de produção foi criado ou alterado.** A criação do bucket privado `report-templates` depende de autorização específica e da definição de quem poderá ler/publicar os modelos.
