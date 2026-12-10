# Validação do controle de requisições — 30/11/2026

Correção preparada na branch feat/robot-owner-message. Homologada em prévia isolada e promovida ao executor de produção v15.

- Consultas Movidesk serializadas por execução, com intervalo mínimo de 1,5 segundo.
- Resposta 429 em GET permite uma única repetição, respeitando Retry-After até 10 segundos. Esperas maiores interrompem a consulta; ausência do cabeçalho usa cinco segundos.
- PATCH e falhas de rede não têm repetição automática.
- O executor retorna no máximo uma página de cinco chamados por invocação, mantendo a retomada existente.
- Se uma leitura recebe 429 após resultados parciais, o cursor aponta para o último chamado concluído. Sem progresso, retorna 429 sem afirmar conclusão.
- Mantidos os bloqueios de revisão, reserva diária, revalidação e confirmação por leitura.

Validação local: 93 testes do robô aprovados, com provedores simulados. Teste de endpoint usa o TypeScript do executor e verifica resposta parcial, ausência de progresso e ausência de gravações em modo somente leitura.

Limites: o intervalo é local à invocação; não controla outros sistemas que usam o mesmo token. Erro 429 sem progresso ainda será tratado pelo agendamento existente como erro e não terá retomada automática. Os agendamentos foram preservados. A publicação no executor está registrada abaixo.

## Homologação autenticada em prévia isolada

Função alert-center-robot-rate-preview v1, com JWT e acesso administrativo/cron preservados. O código rejeita qualquer modo diferente de read-only antes das consultas e mantém real=false.

- Requisição 11896: modo execute rejeitado com HTTP 403.
- Requisição 11895: HTTP 200, cinco chamados consultados, quatro planos, zero erros de revisão; deliveryEnabled=false. Cursor 97702.
- Requisição 11902: retomada desse cursor retornou HTTP 200, mais cinco chamados e cinco planos, zero erros de revisão; deliveryEnabled=false. Cursor 100123.
- Total da amostra: dez chamados, nove planos de acompanhamento, nenhuma mensagem ou reserva no histórico consultado.
- As duas páginas retornaram complete=false: cobertura parcial, sem afirmar auditoria de toda a base. Não houve 429 nessa amostra; o tratamento de 429 foi validado pelos testes simulados.
- Quatro workflows do commit ec51d8f2dd4c05fb29d22c983619a07989f44432 aprovados. A versão do executor de produção e os agendamentos não foram alterados.

## Publicação do executor v15

Em 30/11/2026, após os testes e a homologação da prévia, o controle de requisições foi promovido à função alert-center-robot-executor v15. Antes da publicação, o index da v14 foi comparado com o código base revisado; após a publicação todos os arquivos foram conferidos com o pacote preparado. JWT mantido ativo.

A requisição 11908 ao executor oficial retornou HTTP 200 em read-only, deliveryEnabled=false, cinco chamados consultados e quatro planos. Não foi disparada execução real manual. Os jobs 17 e 18 mantiveram seus horários e ativação. A execução real completa continua dependente do agendamento; o resultado desta amostra não comprova entrega de cobranças nem cobertura total.
