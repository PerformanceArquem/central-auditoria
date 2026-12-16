-- Homologacao: impedir que pontuacoes oficiais sejam gravadas para
-- chamados Movidesk excluidos ou sem apontamento valido.
-- Nao altera dados historicos; relatorios e alertas filtram inelegiveis.

create or replace function public.audit_monitoria_enforce_eligible_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_appointment_key text;
begin
  -- Rascunhos/provisorias podem existir sem pontuacao oficial.
  -- Toda nota aprovada (inclusive revisoes) exige vinculo Movidesk elegivel.
  if new.review_status <> 'approved' and new.score_approved is null then
    return new;
  end if;

  if new.channel <> 'chat' or new.source_id !~ '^[0-9]{1,12}$' then
    raise exception 'Pontuacao oficial exige chamado Movidesk elegivel'
      using errcode = '23514', constraint = 'monitoria_score_requires_eligible_ticket';
  end if;

  -- Bloqueia concorrencia com atualizacao do payload do chamado durante a validacao.
  select t.payload
    into v_payload
    from public.audit_direct_tickets t
   where t.ticket_id = new.source_id
   for key share;

  if not found or v_payload is null or jsonb_typeof(v_payload) <> 'object'
     or lower(btrim(coalesce(v_payload ->> 'isDeleted', 'false'))) in ('true','1')
     or lower(btrim(coalesce(v_payload ->> 'deleted', 'false'))) in ('true','1') then
    raise exception 'Chamado Movidesk excluido ou sem situacao confirmada; pontuacao bloqueada'
      using errcode = '23514', constraint = 'monitoria_score_requires_eligible_ticket';
  end if;

  -- A trava impede que um apontamento seja invalidado antes do commit da nota.
  select a.appointment_key
    into v_appointment_key
    from public.audit_direct_appointments a
   where a.ticket_id = new.source_id
     and a.is_valid is true
   order by a.appointment_date desc nulls last
   limit 1
   for key share;

  if not found then
    raise exception 'Chamado sem apontamento valido; pontuacao bloqueada'
      using errcode = '23514', constraint = 'monitoria_score_requires_eligible_ticket';
  end if;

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
