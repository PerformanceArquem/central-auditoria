# Preparação da integração Zenvia na Edge Function

Status: **pendente de configuração segura e homologação**. Este documento registra somente nomes de variáveis; não contém nem solicita valores.

A Edge Function `audit-email-dispatch` passa a esperar estas configurações no ambiente de funções Supabase:

| Nome | Uso |
|---|---|
| `ZENVIA_VOICE_ACCESS_TOKEN` | Autenticação de leitura na API Zenvia Voice |
| `ZENVIA_VOICE_QUEUE_ID` | Identificador previamente homologado da fila usada para TME |
| `ZENVIA_SUPPORT_EXTENSION_IDS` | Lista separada por vírgula dos IDs de ramal aprovados para os totais do Suporte |

A função já utiliza `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para as consultas internas existentes. O código não envia a chave Supabase à Zenvia: o token Zenvia é enviado somente ao host `voice-api.zenvia.com`, enquanto a chave Supabase é usada somente no endpoint REST do próprio projeto para resolver nomes de colaboradores.

## Antes de homologar

1. Um administrador deve verificar, no painel seguro de Edge Function Secrets, se os nomes acima estão configurados no projeto de homologação.
2. Não copiar tokens ou valores para GitHub, arquivos, logs, chamados ou conversas.
3. Confirmar a fila do Suporte e a relação dos IDs de ramal por processo administrativo já aprovado.
4. Executar apenas testes com mocks antes de qualquer consulta de prévia autenticada.
5. A prévia deve permanecer somente leitura. Nenhum envio de e-mail é necessário para validar Voz × Chat.

Se o token Zenvia não estiver configurado, o relatório combinado falha fechado com mensagem explícita; não substitui indicadores ausentes por zero.
