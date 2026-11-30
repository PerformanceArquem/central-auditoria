# Validação do controle de requisições — 30/11/2026

Correção preparada na branch feat/robot-owner-message. Não publicada no Supabase.

- Consultas Movidesk serializadas por execução, com intervalo mínimo de 1,5 segundo.
- Resposta 429 em GET permite uma única repetição, respeitando Retry-After até 10 segundos. Esperas maiores interrompem a consulta; ausência do cabeçalho usa cinco segundos.
- PATCH e falhas de rede não têm repetição automática.
- O executor retorna no máximo uma página de cinco chamados por invocação, mantendo a retomada existente.
- Se uma leitura recebe 429 após resultados parciais, o cursor aponta para o último chamado concluído. Sem progresso, retorna 429 sem afirmar conclusão.
- Mantidos os bloqueios de revisão, reserva diária, revalidação e confirmação por leitura.

Validação local: 93 testes do robô aprovados, com provedores simulados. Teste de endpoint usa o TypeScript do executor e verifica resposta parcial, ausência de progresso e ausência de gravações em modo somente leitura.

Limites: o intervalo é local à invocação; não controla outros sistemas que usam o mesmo token. Erro 429 sem progresso ainda será tratado pelo agendamento existente como erro e não terá retomada automática. Nenhum agendamento ou função de produção foi modificado. A validação autenticada dessa versão permanece pendente antes da publicação.
