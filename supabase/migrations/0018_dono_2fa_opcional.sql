-- Verificação em duas etapas opcional para o dono da plataforma, como já é para a administradora de salão.
-- Quem ativou continua precisando do código. Execute uma única vez, depois de 0017.
begin;

create or replace function is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select is_owner_account()
     and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
$$;

commit;
