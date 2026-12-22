-- Completa o MVP: combinações proibidas, próximo horário livre, fila de e-mails, consentimentos,
-- dados de saúde, validade e recuperação do link, encaixe com confirmação, segundo fator e fotos.
-- Execute uma única vez, depois de 0001_schema.sql. Não apaga dados.
begin;

-- ---------- tabelas ----------

alter table professionals
  add column tagline text not null default '',
  add column instagram text not null default '',
  add column photo_url text not null default '',
  add column notify_email text not null default '',
  add column privacy_text text not null default '';

alter table appointments
  add column contact_email text not null default '',
  add column cancelled_by text check (cancelled_by in ('client', 'admin')),
  add column cancel_reason text not null default '' check (length(cancel_reason) <= 300);

-- Pares de serviços que não podem ser agendados juntos (guardados sempre com a < b).
create table service_conflicts (
  a uuid not null references services(id) on delete cascade,
  b uuid not null references services(id) on delete cascade,
  primary key (a, b),
  check (a < b)
);

create table consents (
  id bigint generated always as identity primary key,
  client_id uuid not null references clients(id) on delete cascade,
  appointment_id uuid references appointments(id) on delete set null,
  purpose text not null check (purpose in ('policy', 'health')),
  text_version text not null default '',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index on consents (client_id, purpose);

-- Dado sensível (LGPD): fica fora do cadastro e só existe com consentimento ativo.
create table client_health (
  client_id uuid primary key references clients(id) on delete cascade,
  notes text not null check (length(notes) between 1 and 2000),
  updated_at timestamptz not null default now()
);

-- Fila de e-mails. O token fica aqui só até o envio e nunca é legível pelo painel.
create table notifications (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  appointment_id uuid references appointments(id) on delete cascade,
  audience text not null check (audience in ('client', 'professional')),
  type text not null check (type in ('confirmed', 'changed', 'cancelled', 'link', 'daily_agenda')),
  recipient text not null,
  token text,
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'expired')),
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on notifications (status, next_try_at);

-- Limite de tentativas por origem. Guarda só o hash do IP, por um dia.
create table request_log (
  source text not null,
  action text not null,
  at timestamptz not null default now()
);
create index on request_log (source, action, at);

alter table audit_log
  alter column appointment_id drop not null,
  add column professional_id uuid references professionals(id) on delete cascade,
  add column entity text not null default 'appointments';
update audit_log l set professional_id = a.professional_id from appointments a where a.id = l.appointment_id;
create index on audit_log (professional_id, at desc);

-- ---------- acesso da profissional ----------

-- Com o segundo fator ativado, só vale a sessão que passou por ele.
create or replace function is_admin(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid() and professional_id = p)
     and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'))
$$;

-- ---------- auditoria ----------

create or replace function audit_appointment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (appointment_id, professional_id, actor, action, before, after)
  values (new.id, new.professional_id, auth.uid(), tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'token_hash' end,
          to_jsonb(new) - 'token_hash');
  return new;
end $$;

create function audit_settings() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        p uuid;
begin
  if o is not distinct from n then return null; end if;
  p := (coalesce(n, o)->>(case when tg_table_name = 'professionals' then 'id' else 'professional_id' end))::uuid;
  -- Em exclusão em cascata a profissional já não existe.
  if exists (select 1 from professionals where id = p) then
    insert into audit_log (professional_id, actor, entity, action, before, after)
    values (p, auth.uid(), tg_table_name, tg_op, o, n);
  end if;
  return null;
end $$;
create trigger services_audit after insert or update or delete on services
  for each row execute function audit_settings();
create trigger professionals_audit after update on professionals
  for each row execute function audit_settings();
create trigger hours_audit after insert or update or delete on working_hours
  for each row execute function audit_settings();
create trigger exceptions_audit after insert or update or delete on schedule_exceptions
  for each row execute function audit_settings();

-- ---------- disponibilidade ----------

create or replace function service_totals(p uuid, ids uuid[], only_active boolean)
returns table (duration int, prep int, after int, total int)
language plpgsql stable security definer set search_path = public as $$
declare n int; addons int; pro professionals;
begin
  select * into pro from professionals where id = p;
  if coalesce(cardinality(ids), 0) = 0 or cardinality(ids) > 8 then raise exception 'invalid_services'; end if;
  select count(*), count(*) filter (where is_addon) into n, addons from services
   where id = any(ids) and professional_id = p and (not only_active or (active and archived_at is null));
  if n <> cardinality(ids) then raise exception 'invalid_services'; end if;
  if only_active and (addons = n or (not pro.allow_multiple and n - addons > 1)
     or exists (select 1 from service_conflicts c where c.a = any(ids) and c.b = any(ids))) then
    raise exception 'invalid_services';
  end if;
  return query select sum(duration_minutes)::int, max(prep_minutes)::int,
      greatest(max(cleanup_minutes), max(margin_minutes), pro.min_gap_minutes)::int,
      sum(price_cents)::int
    from services where id = any(ids);
end $$;

-- Expediente de um dia, já com folgas e horários especiais aplicados.
create function day_periods(p uuid, d date) returns table (starts time, ends time)
language sql stable security definer set search_path = public as $$
  with ex as (
    select e.kind, e.starts, e.ends from schedule_exceptions e
     where e.professional_id = p and d between e.start_date and e.end_date
  )
  select ex.starts, ex.ends from ex
   where ex.kind = 'special' and not exists (select 1 from ex where kind = 'closed')
  union all
  select w.starts, w.ends from working_hours w
   where w.professional_id = p and w.weekday = extract(dow from d)::int and not exists (select 1 from ex)
$$;

-- Na remarcação (exclude), valem a duração e as folgas gravadas na reserva original,
-- mesmo que o serviço tenha sido alterado ou arquivado depois.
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
          and a.busy && tstzrange(c.s - prep, c.s + len + aft))
   order by 1;
end $$;

-- Dias com ao menos um horário livre (no máximo 45 por consulta).
create function free_days(p uuid, ids uuid[], d_from date, d_to date, exclude uuid) returns setof date
language sql stable security definer set search_path = public as $$
  select g::date from generate_series(greatest(d_from, current_date - 1)::timestamp,
                                      least(d_to, d_from + 45)::timestamp, interval '1 day') g
   where exists (select 1 from free_slots(p, ids, g::date, exclude))
$$;

create function available_days(p uuid, ids uuid[], d_from date, d_to date) returns setof date
language sql stable security definer set search_path = public as
$$ select * from free_days(p, ids, d_from, d_to, null) $$;

-- Primeiro horário livre. Sem serviços informados, considera o serviço principal mais curto.
create function next_available(p uuid, ids uuid[] default null) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare pro professionals; today date; r timestamptz;
begin
  select * into pro from professionals where id = p;
  if not found then return null; end if;
  if coalesce(cardinality(ids), 0) = 0 then
    select array[id] into ids from services
     where professional_id = p and active and archived_at is null and not is_addon
     order by duration_minutes, position limit 1;
    if ids is null then return null; end if;
  end if;
  today := (now() at time zone pro.timezone)::date;
  for i in 0..pro.max_days_ahead loop
    select min(s) into r from free_slots(p, ids, today + i, null) s;
    if r is not null then return r; end if;
  end loop;
  return null;
end $$;

-- ---------- fila de e-mails ----------

-- As funções públicas deixam o token em app.token, só durante a transação, para o e-mail levar o link.
create function enqueue_appointment_mail() returns trigger
language plpgsql security definer set search_path = public as $$
declare kind_ text; pro professionals; tok text := nullif(current_setting('app.token', true), '');
begin
  if new.kind <> 'booking' or new.starts_at <= now() then return null; end if;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then kind_ := 'confirmed'; end if;
  elsif old.status = 'confirmed' and new.status = 'cancelled' then kind_ := 'cancelled';
  elsif new.status = 'confirmed' and old.status = 'confirmed' and new.starts_at <> old.starts_at then kind_ := 'changed';
  end if;
  if kind_ is null then return null; end if;

  if new.contact_email <> '' then
    insert into notifications (professional_id, appointment_id, audience, type, recipient, token, dedupe_key)
    values (new.professional_id, new.id, 'client', kind_, new.contact_email, tok,
            concat_ws(':', new.id, 'client', kind_, txid_current())) on conflict do nothing;
  end if;
  select * into pro from professionals where id = new.professional_id;
  if pro.notify_email <> '' and not is_admin(new.professional_id) then
    insert into notifications (professional_id, appointment_id, audience, type, recipient, dedupe_key)
    values (new.professional_id, new.id, 'professional', kind_, pro.notify_email,
            concat_ws(':', new.id, 'professional', kind_, txid_current())) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger appointments_mail after insert or update on appointments
  for each row execute function enqueue_appointment_mail();

create function mark_cancellation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := case when is_admin(new.professional_id) then 'admin' else 'client' end;
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null; new.cancel_reason := '';
  end if;
  return new;
end $$;
create trigger appointments_cancellation before update of status on appointments
  for each row execute function mark_cancellation();

create function claim_notifications(p_limit int default 20) returns setof jsonb
language plpgsql security definer set search_path = public as $$
begin
  -- Aviso velho confunde mais do que ajuda.
  update notifications set status = 'expired', token = null
   where status = 'pending' and created_at < now() - interval '2 days';
  update notifications n set status = 'expired', token = null from appointments a
   where a.id = n.appointment_id and n.status = 'pending' and a.status = 'cancelled' and n.type <> 'cancelled';

  return query
  with picked as (
    select id from notifications
     where (status = 'pending' and next_try_at <= now())
        or (status = 'sending' and locked_at < now() - interval '10 minutes')
     order by created_at limit least(p_limit, 100) for update skip locked
  ), claimed as (
    update notifications n set status = 'sending', attempts = attempts + 1, locked_at = now()
      from picked where n.id = picked.id returning n.*
  )
  select jsonb_build_object(
    'id', c.id, 'type', c.type, 'audience', c.audience, 'recipient', c.recipient, 'token', c.token,
    'salon', jsonb_build_object('name', p.name, 'phone', p.phone, 'address', p.address, 'policy_text', p.policy_text,
                                'reply_to', p.notify_email),
    'appointment', (select appointment_json(a) || jsonb_build_object('phone', cl.phone, 'cancel_reason', a.cancel_reason)
                      from appointments a left join clients cl on cl.id = a.client_id where a.id = c.appointment_id),
    'agenda', case when c.type = 'daily_agenda' then coalesce((
        select jsonb_agg(appointment_json(a) || jsonb_build_object('phone', cl.phone) order by a.starts_at)
          from appointments a join clients cl on cl.id = a.client_id
         where a.professional_id = p.id and a.kind = 'booking' and a.status = 'confirmed'
           and (a.starts_at at time zone p.timezone)::date = (now() at time zone p.timezone)::date), '[]') end)
  from claimed c join professionals p on p.id = c.professional_id;
end $$;

create function finish_notification(p_id uuid, p_ok boolean, p_error text default '') returns void
language sql security definer set search_path = public as $$
  update notifications set
    status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
    token = case when p_ok or attempts >= 5 then null else token end,
    sent_at = case when p_ok then now() end,
    last_error = left(coalesce(p_error, ''), 300),
    next_try_at = now() + make_interval(mins => 5 * power(2, attempts)::int)
  where id = p_id and status = 'sending'
$$;

-- Rotina diária: agenda do dia por e-mail e limpeza de registros temporários.
create function daily_routine() returns void
language sql security definer set search_path = public as $$
  insert into notifications (professional_id, audience, type, recipient, dedupe_key)
  select id, 'professional', 'daily_agenda', notify_email,
         concat_ws(':', 'agenda', id, (now() at time zone timezone)::date)
    from professionals where notify_email <> '' on conflict do nothing;
  delete from request_log where at < now() - interval '1 day';
  delete from notifications where created_at < now() - interval '90 days';
$$;

-- ---------- API da cliente ----------

create function check_rate(p_source text, p_action text, p_max int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_source, '') = '' then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source || p_action, 1));
  if (select count(*) from request_log where source = p_source and action = p_action and at > now() - interval '1 hour') >= p_max then
    raise exception 'rate_limited';
  end if;
  insert into request_log (source, action) values (p_source, p_action);
end $$;

drop function public_profile();
create function public_profile()
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean,
               tagline text, instagram text, photo_url text, privacy_text text)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple,
         tagline, instagram, photo_url, privacy_text
    from professionals order by created_at limit 1
$$;

-- Só o servidor do site chama (chave secreta), depois de conferir a proteção contra robôs.
drop function book_appointment(uuid, uuid[], timestamptz, text, text, text, text, boolean);
create function book_appointment(
  p uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_email text,
  p_notes text, p_token text, p_accept boolean, p_user uuid default null, p_source text default '')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pro professionals; t record; c clients; a uuid; d date;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into pro from professionals where id = p;
  if not found then raise exception 'invalid_services'; end if;
  if p_start is null then raise exception 'slot_unavailable'; end if;
  perform lock_day(p, p_start);
  select id into a from appointments where token_hash = hash_token(p_token);
  if found then return a; end if;
  perform check_rate(p_source, 'book', 20);

  if v_phone ~ '^55[0-9]{10,11}$' then v_phone := substr(v_phone, 3); end if;
  if length(v_name) not between 2 and 80 or v_phone !~ '^[1-9][0-9]{9,10}$'
     or length(coalesce(p_notes, '')) > 500 or length(v_email) > 200
     or (v_email <> '' and v_email !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$') then raise exception 'invalid_data'; end if;
  if p_accept is not true then raise exception 'policy_required'; end if;

  d := (p_start at time zone pro.timezone)::date;
  select * into t from service_totals(p, ids, true);
  if not exists (select 1 from free_slots(p, ids, d, null) s where s = p_start) then
    raise exception 'slot_unavailable';
  end if;

  -- Nunca sobrescreve o cadastro existente com o que veio do formulário público.
  insert into clients (professional_id, name, phone, email) values (p, v_name, v_phone, nullif(v_email, ''))
    on conflict (professional_id, phone) do nothing;
  select * into c from clients where professional_id = p and phone = v_phone for update;
  if c.blocked then raise exception 'not_allowed'; end if;
  if (select count(*) from appointments where client_id = c.id and status = 'confirmed' and starts_at > now())
     >= pro.max_open_per_phone then raise exception 'too_many'; end if;

  perform set_config('app.token', p_token, true);
  begin
    insert into appointments (professional_id, client_id, contact_name, contact_email, user_id, starts_at, ends_at,
                              busy, notes, total_cents, token_hash, policy_accepted_at)
    values (p, c.id, v_name, v_email, p_user, p_start, p_start + make_interval(mins => t.duration),
            tstzrange(p_start - make_interval(mins => t.prep), p_start + make_interval(mins => t.duration + t.after)),
            btrim(coalesce(p_notes, '')), t.total, hash_token(p_token), now())
    returning id into a;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  perform set_config('app.token', '', true);
  perform insert_items(a, ids);
  insert into consents (client_id, appointment_id, purpose, text_version)
  values (c.id, a, 'policy', md5(pro.policy_text || pro.privacy_text));
  return a;
end $$;

-- O link vale até 60 dias depois do atendimento.
create function by_token(p_token text) returns appointments
language sql stable security definer set search_path = public as $$
  select a from appointments a where token_hash = hash_token(p_token) and ends_at > now() - interval '60 days'
$$;

create or replace function get_appointment(p_token text) returns jsonb
language sql stable security definer set search_path = public as
$$ select appointment_json(a) from by_token(p_token) a where a.id is not null $$;

drop function cancel_appointment(text);
create function cancel_appointment(p_token text, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  a := changeable(p_token);
  update appointments set status = 'cancelled', cancel_reason = left(btrim(coalesce(p_reason, '')), 300) where id = a.id;
end $$;

create or replace function reschedule_slots(p_token text, d date) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare a appointments := by_token(p_token);
begin
  if a.id is null then return; end if;
  return query select * from free_slots(a.professional_id,
    array(select service_id from appointment_services where appointment_id = a.id), d, a.id);
end $$;

create function reschedule_days(p_token text, d_from date, d_to date) returns setof date
language plpgsql stable security definer set search_path = public as $$
declare a appointments := by_token(p_token);
begin
  if a.id is null then return; end if;
  return query select * from free_days(a.professional_id,
    array(select service_id from appointment_services where appointment_id = a.id), d_from, d_to, a.id);
end $$;

create or replace function reschedule_appointment(p_token text, p_start timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments; tz text; before interval; after interval; len interval;
begin
  a := changeable(p_token);
  perform lock_day(a.professional_id, p_start);
  select timezone into tz from professionals where id = a.professional_id;
  if p_start is null or not exists (
       select 1 from reschedule_slots(p_token, (p_start at time zone tz)::date) s where s = p_start)
  then raise exception 'slot_unavailable'; end if;
  before := a.starts_at - lower(a.busy); len := a.ends_at - a.starts_at; after := upper(a.busy) - a.ends_at;
  perform set_config('app.token', p_token, true);
  begin
    update appointments set starts_at = p_start, ends_at = p_start + len,
      busy = tstzrange(p_start - before, p_start + len + after) where id = a.id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  perform set_config('app.token', '', true);
end $$;

-- Envia links novos ao e-mail informado na reserva. Nunca revela se o e-mail existe.
create function recover_links(p_email text, p_source text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r record; tok text; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  perform check_rate(p_source, 'recover', 5);
  if v_email = '' then return; end if;
  for r in select id, professional_id from appointments
            where contact_email = v_email and status = 'confirmed' and starts_at > now()
              and not exists (select 1 from notifications n where n.appointment_id = appointments.id
                              and n.type = 'link' and n.created_at > now() - interval '15 minutes')
            order by starts_at limit 5 loop
    tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    update appointments set token_hash = hash_token(tok) where id = r.id;
    insert into notifications (professional_id, appointment_id, audience, type, recipient, token, dedupe_key)
    values (r.professional_id, r.id, 'client', 'link', v_email, tok, concat_ws(':', r.id, 'link', txid_current()));
  end loop;
end $$;

-- ---------- ações da profissional ----------

-- Na alteração, o preço e a duração dos serviços já contratados são preservados.
drop function admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text);
create function admin_save_booking(
  p uuid, p_id uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_email text, p_notes text, p_force boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare t record; c clients; a uuid; tz text; dur int; tot int; v_end timestamptz; v_busy tstzrange; d date;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  if v_phone ~ '^55[0-9]{10,11}$' then v_phone := substr(v_phone, 3); end if;
  if length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[1-9][0-9]{9,10}$' or p_start is null
     or (v_email <> '' and v_email !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$') then
    raise exception 'invalid_data';
  end if;
  perform lock_day(p, p_start);
  select * into t from service_totals(p, ids, false);
  select sum(coalesce(i.duration_minutes, s.duration_minutes)), sum(coalesce(i.price_cents, s.price_cents)) into dur, tot
    from services s left join appointment_services i on i.service_id = s.id and i.appointment_id = p_id
   where s.id = any(ids);
  v_end := p_start + make_interval(mins => dur);
  v_busy := tstzrange(p_start - make_interval(mins => t.prep), v_end + make_interval(mins => t.after));

  select timezone into tz from professionals where id = p;
  d := (p_start at time zone tz)::date;
  if p_force is not true and not exists (
       select 1 from day_periods(p, d) dp
        where lower(v_busy) >= (d + dp.starts) at time zone tz and upper(v_busy) <= (d + dp.ends) at time zone tz) then
    raise exception 'outside_hours';
  end if;

  insert into clients (professional_id, name, phone, email) values (p, btrim(p_name), v_phone, nullif(v_email, ''))
    on conflict (professional_id, phone) do update
      set name = excluded.name, email = coalesce(excluded.email, clients.email) returning * into c;
  begin
    if p_id is null then
      insert into appointments (professional_id, client_id, contact_name, contact_email, starts_at, ends_at, busy, notes, total_cents, source)
      values (p, c.id, btrim(p_name), v_email, p_start, v_end, v_busy, coalesce(p_notes, ''), tot, 'admin') returning id into a;
      perform insert_items(a, ids);
    else
      update appointments set client_id = c.id, contact_name = btrim(p_name), contact_email = v_email, starts_at = p_start,
        ends_at = v_end, busy = v_busy, notes = coalesce(p_notes, ''), total_cents = tot
      where id = p_id and professional_id = p and kind = 'booking' and status = 'confirmed' returning id into a;
      if a is null then raise exception 'not_found'; end if;
      delete from appointment_services where appointment_id = a and not (service_id = any(ids));
      perform insert_items(a, array(select unnest(ids) except select service_id from appointment_services where appointment_id = a));
    end if;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  return a;
end $$;

create function admin_set_conflicts(p_service uuid, ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare p uuid;
begin
  select professional_id into p from services where id = p_service;
  if p is null or not is_admin(p) then raise exception 'not_allowed'; end if;
  delete from service_conflicts where a = p_service or b = p_service;
  insert into service_conflicts
  select least(id, p_service), greatest(id, p_service) from services
   where id = any(ids) and id <> p_service and professional_id = p;
end $$;

-- Sem consentimento, as informações de saúde são apagadas.
create function admin_save_health(p_client uuid, p_consent boolean, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare p uuid; v_notes text := btrim(coalesce(p_notes, ''));
begin
  select professional_id into p from clients where id = p_client;
  if p is null or not is_admin(p) then raise exception 'not_allowed'; end if;
  if p_consent is not true then
    update consents set revoked_at = now() where client_id = p_client and purpose = 'health' and revoked_at is null;
    delete from client_health where client_id = p_client;
    return;
  end if;
  if not exists (select 1 from consents where client_id = p_client and purpose = 'health' and revoked_at is null) then
    insert into consents (client_id, purpose, text_version) values (p_client, 'health', 'v1');
  end if;
  if v_notes = '' then delete from client_health where client_id = p_client;
  else
    insert into client_health (client_id, notes) values (p_client, v_notes)
      on conflict (client_id) do update set notes = excluded.notes, updated_at = now();
  end if;
end $$;

-- Pedido de exclusão (LGPD): remove o que identifica a cliente e mantém os números da agenda.
create function admin_erase_client(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p uuid;
begin
  select professional_id into p from clients where id = p_client;
  if p is null or not is_admin(p) then raise exception 'not_allowed'; end if;
  if exists (select 1 from appointments where client_id = p_client and status = 'confirmed' and starts_at > now()) then
    raise exception 'has_future';
  end if;
  delete from notifications where appointment_id in (select id from appointments where client_id = p_client);
  delete from client_health where client_id = p_client;
  delete from consents where client_id = p_client;
  update appointments set contact_name = 'Cliente removida', contact_email = '', notes = '', cancel_reason = '',
    token_hash = null, user_id = null where client_id = p_client;
  update audit_log set before = null, after = null
   where appointment_id in (select id from appointments where client_id = p_client);
  update clients set name = 'Cliente removida', email = null, internal_notes = '', blocked = false,
    phone = '00' || lpad((floor(random() * 1e11))::bigint::text, 11, '0') where id = p_client;
end $$;

-- ---------- RLS e permissões ----------

alter table service_conflicts enable row level security;
alter table consents enable row level security;
alter table client_health enable row level security;
alter table notifications enable row level security;
alter table request_log enable row level security;

revoke all on service_conflicts, consents, client_health, notifications, request_log from anon, authenticated;

grant select on service_conflicts to anon, authenticated;
create policy conflicts_read on service_conflicts for select using (true);

grant select on consents, client_health to authenticated;
create policy consents_admin on consents for select to authenticated
  using (exists (select 1 from clients c where c.id = client_id and is_admin(c.professional_id)));
create policy health_admin on client_health for select to authenticated
  using (exists (select 1 from clients c where c.id = client_id and is_admin(c.professional_id)));

grant select (id, professional_id, appointment_id, audience, type, status, attempts, last_error, created_at, sent_at)
  on notifications to authenticated;
create policy notifications_admin on notifications for select to authenticated using (is_admin(professional_id));

drop policy audit_admin on audit_log;
create policy audit_admin on audit_log for select to authenticated using (is_admin(professional_id));

grant update (cancel_reason) on appointments to authenticated;

-- O Supabase libera funções novas para todos por padrão: revoga tudo e concede só o necessário.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_admin(uuid), public_profile(), available_slots(uuid, uuid[], date),
  available_days(uuid, uuid[], date, date), next_available(uuid, uuid[]), get_appointment(text),
  cancel_appointment(text, text), reschedule_slots(text, date), reschedule_days(text, date, date),
  reschedule_appointment(text, timestamptz) to anon, authenticated;
grant execute on function my_appointments(), admin_block(uuid, timestamptz, timestamptz, text),
  admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text, text, boolean), admin_new_link(uuid),
  admin_set_conflicts(uuid, uuid[]), admin_save_health(uuid, boolean, text), admin_erase_client(uuid) to authenticated;
grant execute on function book_appointment(uuid, uuid[], timestamptz, text, text, text, text, text, boolean, uuid, text),
  recover_links(text, text), claim_notifications(int), finish_notification(uuid, boolean, text), daily_routine() to service_role;

-- ---------- fotos ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;

-- Cada profissional só grava na pasta com o próprio identificador.
create policy fotos_admin on storage.objects for all to authenticated
  using (bucket_id = 'fotos' and exists (select 1 from public.admins a
         where a.user_id = auth.uid() and a.professional_id::text = split_part(name, '/', 1) and public.is_admin(a.professional_id)))
  with check (bucket_id = 'fotos' and exists (select 1 from public.admins a
         where a.user_id = auth.uid() and a.professional_id::text = split_part(name, '/', 1) and public.is_admin(a.professional_id)));

commit;
