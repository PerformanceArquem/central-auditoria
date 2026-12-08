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

Sem token, a geração combinada deve falhar de forma fechada. Sem IDs homologados de ramais do Suporte, os indicadores específicos do grupo permanecem indisponíveis; sem ID de fila, o TME permanece indisponível. A homologação usa mocks e não chama o provedor de e-mail.
