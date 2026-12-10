# Chave global de envio de e-mails

A chave fica em **Gerenciar e-mails → Envio de e-mails**. A instalação inicia desligada.
Somente administradores ativos autenticados podem consultar e alterar o estado.

- O servidor consulta o estado antes da geração e imediatamente antes do envio.
- Relatórios, testes individuais, cobranças e Triagem usam o mesmo bloqueio.
- Estado ausente ou indisponível bloqueia o envio.
- Desligar pausa os agendamentos conhecidos, preservando frequências e destinatários, inclusive `audit-alert-email-six-sectors` (job 16).
- Ligar exige confirmação explícita e restaura somente os agendamentos ativos antes da pausa; não reenvia registros `failed`. O job 16 só é retomado se estiver registrado com `enabled_on_resume=true`.
- Alterações são registradas em `audit_email_run_logs`, com controle de revisão concorrente.

O controle do Apps Script também exige a sessão JWT atual do administrador, verificada na ação administrativa existente. A credencial compartilhada de envio, sozinha, não permite ligar nem desligar a chave. Não gravar JWTs ou credenciais em arquivos ou logs.

Instalação do Apps Script: preservar a fonte instalada. Depois da autenticação do `doPost`, tratar `email_delivery_control` com `arquemEmailDeliveryControl_(dados,props)`; para outras ações de envio, bloquear enquanto `ARQUEM_EMAILS_PAUSED` for diferente de `false`. As ações de leitura `capabilities`, `triage_validate` e `voice_chat_preview` continuam disponíveis. O helper está em `apps-script/email-delivery-control-guard.gs`.

Banco: `ops/sql/email-delivery-control.sql`. RPC exposta somente ao papel interno `service_role`; a autorização do administrador é verificada na API antes da chamada. Nenhuma credencial privilegiada é entregue ao navegador.

## Relatório Voz × Chat — dependência direta da Zenvia

A função `audit-email-dispatch` consulta a Zenvia em modo somente leitura, sem passar pela API da Vercel. Antes de qualquer implantação, confirmar no ambiente de secrets da Edge Function a presença de `ZENVIA_VOICE_ACCESS_TOKEN` e, quando aplicável, `ZENVIA_SUPPORT_EXTENSION_IDS` e `ZENVIA_VOICE_QUEUE_ID`. Nunca registrar ou copiar os valores para o repositório, logs, navegador ou mensagens.

A listagem de ramais usa `GET /ramal/relatorio` com `data_inicio`, `data_fim`, `posicao` e `limite=200`, conforme a [documentação da API de Voz](https://totalvoice.github.io/totalvoice-docs/). O intervalo cadastral parte de `2000-01-01` até a data atual; a paginação falha de forma fechada se ultrapassar o teto seguro, em vez de entregar silenciosamente um diretório incompleto. Esse comportamento está coberto por mocks; a resposta real da conta ainda não foi consultada nesta homologação.

`/chamada/relatorio` pode retornar o array `dados.relatorio` sem `dados.total` no formato documentado. Nesse caso, a paginação só encerra ao receber uma página menor que 200; depois de 4.000 registros, faz uma consulta de verificação e falha de forma fechada se ainda houver dados. Quando `total` é informado, ele continua validado e respeitado.

A distribuição individual só inclui os IDs presentes em `ZENVIA_SUPPORT_EXTENSION_IDS`. O nome do ramal é associado ao cadastro ativo do Suporte por igualdade exata do login normalizado com `collaborator_names` (ou por e-mail exato cadastrado); não há atribuição por apelido ou semelhança. Um login sem correspondência segura permanece como não identificado e não é atribuído a outra pessoa. Não há corte dos 30 ou 100 maiores ramais gerais antes desse filtro. Sem a configuração homologada, as linhas individuais ficam vazias. O TME é média apenas dos campos `tempo_espera` efetivamente retornados pela fila; lacunas permanecem explícitas como cobertura parcial, não como zero.

## Proteção de consumo Supabase

- As linhas de chamadas, tentativas e filas são consultadas diretamente na Zenvia e agregadas em memória pela Edge Function. O novo coletor não grava esses registros brutos no Supabase.
- A consulta de identificação do Suporte seleciona somente `email`, `collaborator_name`, `collaborator_names`, `sector` e `active`, filtra `sector=Suporte` e `active=true`, tem `limit=50` e é feita no máximo uma vez por execução do relatório. A mesma resposta alimenta a identificação dos ramais e a lista autorizada; não há uma segunda leitura de destinatários. Sem `ZENVIA_SUPPORT_EXTENSION_IDS`, essa consulta é ignorada.
- O cache da lista é local à execução do relatório e compartilhado entre as janelas de 31 dias. Não existe cache global ou persistente de nomes.
- As leituras auxiliares de avaliações e apontamentos do relatório Voz × Chat têm limite de 2.500 linhas por origem. Os tempos de chat só são consultados para até 300 chamados, em lotes de 150 IDs, com até 1.000 linhas por consulta. Acima de 300 chamados, TMA/TME do chat ficam indisponíveis com aviso, sem buscar mais páginas.
- Ao atingir um limite de leitura de linhas, a consulta falha de forma fechada; o código não continua paginando indefinidamente nem retorna um conjunto truncado como se estivesse completo.

Esses tetos limitam o tráfego gerado por este módulo; não representam uma medição do consumo mensal da conta ou confirmação de que a franquia atual está abaixo do limite. Antes de homologar dados reais, conferir o painel de uso e egress do projeto Supabase.

As ações `dispatch`, `prepare`, `dispatch_noon_partial` e `dispatch_weekly_preliminary` consultam a chave global de e-mails antes de ler feriados, destinatários, apontamentos ou avaliações. Com a chave pausada, retornam sem montar relatórios. Se a leitura da chave falhar ou o estado for desconhecido, também bloqueiam. O envio mantém a segunda verificação imediatamente antes do provedor para cobrir uma pausa feita durante a montagem do relatório.

Sem token, a geração combinada deve falhar de forma fechada. Sem IDs homologados de ramais do Suporte, os indicadores específicos do grupo permanecem indisponíveis; sem ID de fila, o TME permanece indisponível. A homologação usa mocks e não chama o provedor de e-mail.
