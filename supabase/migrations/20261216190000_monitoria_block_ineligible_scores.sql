-- Homologacao: impedir que pontuacoes oficiais sejam gravadas para
-- chamados Movidesk explicitamente marcados como excluidos.
-- Nao altera dados historicos; relatorios e alertas filtram inelegiveis.

create or replace function public.audit_monitoria_enforce_eligible_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  -- Rascunhos/provisorias podem existir sem pontuacao oficial.
  -- Toda nota aprovada (inclusive revisoes) exige vinculo Movidesk elegivel.
  if new.review_status <> 'approved' and new.score_approved is null then
    return new;
  end if;

  -- IS DISTINCT FROM tambem rejeita channel NULL (comparacoes comuns com
  -- NULL resultam em UNKNOWN e poderiam deixar a condicao passar).
  if new.channel is distinct from 'chat'
     or coalesce(new.source_id, '') !~ '^[0-9]{1,12}$' then
    raise exception 'Pontuacao oficial exige chamado Movidesk elegivel'
      using errcode = '23514', constraint = 'monitoria_score_requires_eligible_ticket';
  end if;

  -- Bloqueia concorrencia com atualizacao do payload do chamado durante a validacao.
  select t.payload
    into v_payload
    from public.audit_direct_tickets t
   where t.ticket_id = new.source_id
   for share;

  if not found or v_payload is null or jsonb_typeof(v_payload) <> 'object'
     or lower(btrim(coalesce(v_payload ->> 'isDeleted', 'false'))) in ('true','1')
     or lower(btrim(coalesce(v_payload ->> 'deleted', 'false'))) in ('true','1') then
    raise exception 'Chamado Movidesk excluido ou sem situacao confirmada; pontuacao bloqueada'
      using errcode = '23514', constraint = 'monitoria_score_requires_eligible_ticket';
  end if;

  -- A elegibilidade da monitoria depende do chamado, nao de apontamento de horas.
  -- O bloqueio FOR SHARE no chamado serializa com a sincronizacao do seu payload.
  return new;
end;
$$;

drop trigger if exists audit_monitoria_eligible_ticket_guard
  on public.audit_monitoria_reviews;

create trigger audit_monitoria_eligible_ticket_guard
before insert or update on public.audit_monitoria_reviews
for each row
execute function public.audit_monitoria_enforce_eligible_ticket();

revoke all on function public.audit_monitoria_enforce_eligible_ticket() from public, anon, authenticated;
