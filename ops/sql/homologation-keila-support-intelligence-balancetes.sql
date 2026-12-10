-- HOMOLOGAÇÃO / REVISÃO: configuração dos balancetes da Keila.
-- NÃO EXECUTAR em produção sem autorização explícita.
-- Este arquivo apenas prepara alterações de cadastro; não envia e-mails,
-- não ativa a chave global de envio e não altera agendamentos do banco por si só.
BEGIN;

DO $$
DECLARE
  v_updated integer := 0;
  v_inserted integer := 0;
  v_support_id uuid := '6fef9b8a-cd33-4ef3-8d78-30e07ba1b4e2';
BEGIN
  -- O perfil de Inteligência da Keila passa a abranger apenas os cinco setores pedidos.
  -- A lista de colaboradores é zerada para contemplar todos os colaboradores desses setores.
  UPDATE public.audit_email_recipients
     SET name = 'Keila — Balancete da Inteligência',
         scope = 'management',
         sectors = ARRAY[
           'Testes (QA)',
           'Qualidade',
           'Implantação',
           'Sucesso do Cliente',
           'Treinamento'
         ]::text[],
         collaborator_name = NULL,
         collaborator_names = ARRAY[]::text[],
         updated_at = now()
   WHERE id = 'e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d'::uuid
     AND email = 'inteligencia.gerencia@arquem.com.br'
     AND active = true
     AND scope = 'management';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'Perfil da Keila para Inteligência não corresponde ao cadastro esperado; atualização cancelada.';
  END IF;

  -- Evita duplicidade ou reaproveitamento acidental do identificador da allowlist.
  IF EXISTS (
    SELECT 1 FROM public.audit_email_recipients WHERE id = v_support_id
  ) THEN
    RAISE EXCEPTION 'O identificador reservado ao balancete de Suporte da Keila já existe; revisar manualmente.';
  END IF;

  -- Novo perfil da Keila para Suporte, copiando exatamente a periodicidade do perfil
  -- atual de Carla (diário e semanal; mensal e anual permanecem desligados).
  INSERT INTO public.audit_email_recipients (
    id, name, email, sector, scope, collaborator_name,
    daily_enabled, weekly_enabled, active,
    daily_target_minutes, minimum_percent, sectors,
    monthly_enabled, annual_enabled, collaborator_names,
    production_flow_collaborators, allowed_report_types, linked_user_id, report_sections
  )
  SELECT
    v_support_id,
    'Keila — Balancete do Suporte',
    'inteligencia.gerencia@arquem.com.br',
    source.sector,
    'sector',
    NULL,
    source.daily_enabled,
    source.weekly_enabled,
    true,
    source.daily_target_minutes,
    source.minimum_percent,
    ARRAY['Suporte']::text[],
    source.monthly_enabled,
    source.annual_enabled,
    ARRAY[]::text[],
    ARRAY[]::text[],
    source.allowed_report_types,
    NULL,
    source.report_sections
  FROM public.audit_email_recipients AS source
  WHERE source.id = '40752b0b-c2a4-4031-9496-733b6f846d76'::uuid
    AND source.email = 'financeiro@arquem.com.br'
    AND source.active = true
    AND source.scope = 'sector'
    AND source.sectors = ARRAY['Suporte']::text[]
    AND source.daily_enabled = true
    AND source.weekly_enabled = true;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted <> 1 THEN
    RAISE EXCEPTION 'Perfil-fonte do balancete de Suporte da Carla não corresponde ao esperado; inserção cancelada.';
  END IF;
END $$;

COMMIT;
