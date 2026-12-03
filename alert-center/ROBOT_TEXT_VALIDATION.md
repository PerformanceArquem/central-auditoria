# Padronização das mensagens do robô — 01/12/2026

Aplicada a todos os modelos usados pelo executor: filas antigas, ausência de acompanhamento, previsão vencida ou próxima, ausência de responsável e acompanhamento de cliente.

- Texto organizado em parágrafos e pontos de acompanhamento; dias úteis explicitados.
- Removida a frase “Mensagem automática autorizada”.
- Identificadores técnicos de correlação e escalonamento ficam em comentários HTML, fora do conteúdo visível.
- Preservada a assinatura Alan — Qualidade | Ticket Manager.
- Um único cumprimento e assinatura quando várias regras se aplicam.
- Reserva diária e revalidação permanecem. Caso o provedor remova comentários, a confirmação exige uma nova ação interna, do autor verificado, com o conteúdo correspondente. Aceite HTTP isolado não confirma a gravação.
- Identificação do texto assinado evita que mensagens automáticas sejam contabilizadas como acompanhamento humano, inclusive se comentários forem removidos.

Validação: 99 testes locais passaram. O commit de implementação teve quatro workflows aprovados. Prévia isolada v2 retornou HTTP 200 em read-only, deliveryEnabled=false, com os novos textos e sem a frase removida. Nenhuma nova mensagem real foi criada para homologação. A renderização HTML foi testada com provedores simulados; o próximo registro automático permitirá conferir a apresentação dentro do Movidesk.

Mudança destinada aos próximos registros. Mensagens históricas existentes não são editadas por esta publicação.
