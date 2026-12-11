# Revisão de segurança — checkpoints Movidesk (homologação)

## Escopo desta branch

- Ambiente: somente branch de homologação; nenhuma implantação ou alteração no banco foi realizada por esta branch.
- Nenhum segredo, token, dado real, chamada Movidesk, cron ou e-mail.
- A alteração de código aplicada padroniza a extração de apontamentos recentes para usar exclusivamente `workTime`, alinhada à rotina incremental e ao significado de Horas Apontadas.
- O teste de contrato foi ampliado para cobrir as duas Edge Functions e a fonte de relatório.

## Avanço da janela incremental

O código chama `audit_incremental_finish` com o número de itens lidos, e a consulta usa `$top=5`. Portanto, uma página com menos de cinco itens é o sinal de fim da janela. A função criada manualmente antes apenas somava o offset e não encerrava a janela.

Foi preparado em `ops/sql/homologacao_audit_incremental_finish_window.sql` um SQL de substituição que:
- soma o offset quando a página tem cinco itens;
- quando a página tem menos de cinco itens, zera o offset e avança para a janela contígua de mesma duração;
- mantém a proteção do token e do lease;
- não inicializa o primeiro período.

**Pré-condição:** antes de executar, confirmar com o responsável qual foi a duração pretendida para a janela inicial. A proposta preserva a duração atual (window_end - window_start); não inventa um tamanho novo.

## Substituição atômica dos apontamentos

Ainda não foi implementada. O repositório não contém a migração-base que define `audit_direct_appointments`. A rotina usa `appointment_key` como chave de conflito e envia os campos `ticket_id`, `collaborator_name`, `sector`, `activity`, `appointment_date`, `duration_minutes` e `source_synced_at`, mas isso não confirma os tipos, constraints ou colunas obrigatórias da tabela.

Para evitar criar uma RPC que falhe em produção ou apague apontamentos válidos, precisamos primeiro confirmar a definição real da tabela na homologação. A implementação pretendida será uma única função transacional: validar o JSON, excluir os apontamentos atuais do chamado e inserir o conjunto completo recebido, tudo na mesma transação. Se a inserção falhar, a exclusão será revertida.

## Testes

- O teste estático de contrato foi atualizado para garantir que as duas rotinas usem `workTime` e não façam fallback para `accountedTime`.
- A execução do teste automatizado ainda precisa ocorrer no ambiente de CI da branch; nenhum teste contra Movidesk ou Supabase real foi realizado.

## Não realizado

- Nenhum deploy Cloudflare Pages.
- Nenhum deploy de Edge Function.
- Nenhuma migration aplicada.
- Nenhum registro de checkpoint inicializado.
- Nenhum cron ativado.
- Nenhuma chamada ao Movidesk.
- Nenhum e-mail enviado.
- Nenhuma alteração em Produção ou na Vercel.
- PR #250 permanece independente e intocado.
