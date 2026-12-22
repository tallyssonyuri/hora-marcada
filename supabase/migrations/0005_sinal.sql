-- Sinal por Pix para confirmar reservas feitas pelo site. Execute uma única vez, depois de 0004.
-- Sem chave Pix cadastrada em Ajustes, nada muda: a reserva é confirmada na hora.
-- A cliente tem um prazo para pagar e tocar em "Já paguei"; sem isso, o horário é liberado.
begin;

alter table professionals
  add column pix_key text not null default '' check (length(pix_key) <= 100),
  add column deposit_cents int not null default 2000 check (deposit_cents between 0 and 100000),
  add column deposit_minutes int not null default 60 check (deposit_minutes between 10 and 1440);

-- "Aguardando sinal" = horário confirmado com deposit_due preenchido. Continua ocupando a agenda.
alter table appointments
  add column deposit_cents int not null default 0,
  add column deposit_due timestamptz,
  add column deposit_claimed_at timestamptz,
  add column deposit_paid_at timestamptz;
alter table appointments drop constraint appointments_cancelled_by_check;
alter table appointments add constraint appointments_cancelled_by_check
  check (cancelled_by in ('client', 'admin', 'system'));

create function set_deposit() returns trigger
language plpgsql security definer set search_path = public as $$
declare pro professionals;
begin
  if new.kind <> 'booking' or new.source <> 'online' or new.status <> 'confirmed' then return new; end if;
  select * into pro from professionals where id = new.professional_id;
  if pro.pix_key <> '' and pro.deposit_cents > 0 and new.total_cents > 0 then
    new.deposit_cents := least(pro.deposit_cents, new.total_cents);
    new.deposit_due := now() + make_interval(mins => pro.deposit_minutes);
  end if;
  return new;
end $$;
create trigger appointments_deposit before insert on appointments
  for each row execute function set_deposit();

-- Só cancela o que realmente venceu, por isso pode ser chamada por qualquer pessoa.
create function expire_deposits(p_except uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.expiring', '1', true);
  update appointments set status = 'cancelled', cancel_reason = 'O sinal não foi pago no prazo.'
   where status = 'confirmed' and deposit_due < now() and deposit_claimed_at is null
     and id is distinct from p_except;
  perform set_config('app.expiring', '', true);
end $$;

-- Antes de ocupar um horário, libera as reservas vencidas que ainda estariam no caminho.
create function expire_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform expire_deposits(new.id);
  return new;
end $$;
create trigger appointments_expire before insert or update of busy on appointments
  for each row execute function expire_before_write();

create or replace function mark_cancellation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := case when current_setting('app.expiring', true) = '1' then 'system'
                             when is_admin(new.professional_id) then 'admin' else 'client' end;
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null; new.cancel_reason := '';
    if new.status <> 'confirmed' or old.status <> 'confirmed' then new.deposit_due := null; end if;
  end if;
  return new;
end $$;

-- Horários vencidos já contam como livres, mesmo antes de serem cancelados.
create or replace function free_slots(p uuid, ids uuid[], d date, exclude uuid)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  pro professionals; dow int := extract(dow from d); today date;
  prep interval; len interval; aft interval;
begin
  select * into pro from professionals where id = p;
  if not found or d is null then return; end if;
  today := (now() at time zone pro.timezone)::date;
  if d < today or d > today + pro.max_days_ahead then return; end if;
  if exclude is null then
    select make_interval(mins => t.prep), make_interval(mins => t.duration), make_interval(mins => t.after)
      into prep, len, aft from service_totals(p, ids, true) t;
  else
    select a.starts_at - lower(a.busy), a.ends_at - a.starts_at, upper(a.busy) - a.ends_at
      into prep, len, aft from appointments a where a.id = exclude;
  end if;
  if exists (select 1 from services where id = any(ids) and not (dow = any(allowed_weekdays))) then return; end if;

  return query
  with candidates as (
    select (g at time zone pro.timezone) as s
      from day_periods(p, d) dp,
      lateral generate_series(d + dp.starts + prep, d + dp.ends - (len + aft),
                              make_interval(mins => pro.slot_step_minutes)) g
  )
  select distinct c.s from candidates c
   where c.s >= now() + make_interval(hours => pro.min_notice_hours)
     and not exists (
       select 1 from appointments a
        where a.professional_id = p and a.status <> 'cancelled' and a.id is distinct from exclude
          and not coalesce(a.deposit_due < now() and a.deposit_claimed_at is null, false)
          and a.busy && tstzrange(c.s - prep, c.s + len + aft))
   order by 1;
end $$;

-- A chave Pix só sai junto de uma reserva que está esperando o sinal.
create or replace function appointment_json(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
    'name', a.contact_name, 'notes', a.notes, 'total_cents', a.total_cents,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => p.cancel_limit_hours),
    'service_ids', (select jsonb_agg(service_id) from appointment_services where appointment_id = a.id),
    'services', (select jsonb_agg(name order by name) from appointment_services where appointment_id = a.id),
    'deposit', case when a.status = 'confirmed' and a.deposit_due is not null then jsonb_build_object(
      'cents', a.deposit_cents, 'due', a.deposit_due, 'claimed', a.deposit_claimed_at is not null, 'pix_key', p.pix_key) end)
  from professionals p where p.id = a.professional_id
$$;

create function claim_deposit(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update appointments set deposit_claimed_at = coalesce(deposit_claimed_at, now())
   where token_hash = hash_token(p_token) and status = 'confirmed' and deposit_due is not null
     and (deposit_claimed_at is not null or deposit_due >= now());
  if not found then raise exception 'deposit_expired'; end if;
end $$;

create function admin_confirm_deposit(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where id = p_id for update;
  if not found or not is_admin(a.professional_id) then raise exception 'not_allowed'; end if;
  if a.status <> 'confirmed' or a.deposit_due is null then raise exception 'deposit_expired'; end if;
  update appointments set deposit_due = null, deposit_claimed_at = null, deposit_paid_at = now() where id = p_id;
  if a.contact_email <> '' and a.starts_at > now() then
    insert into notifications (professional_id, appointment_id, audience, type, recipient, dedupe_key)
    values (a.professional_id, a.id, 'client', 'confirmed', a.contact_email, concat_ws(':', a.id, 'client', 'paid'))
    on conflict do nothing;
  end if;
end $$;

drop function public_profile();
create function public_profile()
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean,
               tagline text, instagram text, photo_url text, privacy_text text, theme text,
               deposit_cents int, deposit_minutes int)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple,
         tagline, instagram, photo_url, privacy_text, theme,
         case when pix_key <> '' then deposit_cents else 0 end, deposit_minutes
    from professionals order by created_at limit 1
$$;

revoke execute on function public_profile(), set_deposit(), expire_deposits(uuid), expire_before_write(),
  claim_deposit(text), admin_confirm_deposit(uuid) from public, anon, authenticated;
grant execute on function public_profile(), claim_deposit(text) to anon, authenticated;
grant execute on function expire_deposits(uuid) to anon, authenticated, service_role;
grant execute on function admin_confirm_deposit(uuid) to authenticated;

commit;
