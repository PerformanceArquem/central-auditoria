-- Speeds up the monthly Production metrics filter and stable ticket pagination.
CREATE INDEX IF NOT EXISTS idx_audit_direct_tickets_owner_team_ticket_id
ON public.audit_direct_tickets ((payload->>'ownerTeam'), ticket_id);
