-- Hora Marcada: esquema, segurança (RLS) e regras de agendamento.
create extension if not exists btree_gist;

create table professionals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  address text not null default '',
  policy_text text not null default '',
  timezone text not null default 'America/Sao_Paulo',
  slot_step_minutes int not null default 30 check (slot_step_minutes between 5 and 120),
  min_notice_hours int not null default 2 check (min_notice_hours >= 0),
  max_days_ahead int not null default 60 check (max_days_ahead between 1 and 365),
  min_gap_minutes int not null default 0 check (min_gap_minutes between 0 and 240),
  cancel_limit_hours int not null default 24 check (cancel_limit_hours >= 0),
  max_open_per_phone int not null default 3 check (max_open_per_phone >= 1),
  allow_multiple boolean not null default true,
  created_at timestamptz not null default now()
);

create table admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  professional_id uuid not null references professionals(id) on delete cascade
);

create table services (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  description text not null default '',
  price_cents int not null check (price_cents >= 0),
  duration_minutes int not null check (duration_minutes between 5 and 600),
  prep_minutes int not null default 0 check (prep_minutes between 0 and 120),
  cleanup_minutes int not null default 0 check (cleanup_minutes between 0 and 120),
  margin_minutes int not null default 0 check (margin_minutes between 0 and 120),
  image_url text not null default '',
  is_addon boolean not null default false,
  allowed_weekdays int[] not null default '{0,1,2,3,4,5,6}',
  active boolean not null default true,
  archived_at timestamptz,
  position int not null default 0
);

-- weekday: 0 = domingo. O vão entre dois períodos é o almoço.
create table working_hours (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  starts time not null,
  ends time not null,
  check (ends > starts)
);

-- closed: folga/férias no intervalo de datas. special: horário diferente naquele(s) dia(s).
create table schedule_exceptions (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  kind text not null check (kind in ('closed','special')),
  starts time,
  ends time,
  reason text not null default '',
  check (end_date >= start_date),
  check (kind = 'closed' or (starts is not null and ends > starts))
);

create table clients (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  name text not null,
  phone text not null check (phone ~ '^[0-9]{10,13}$'),
  email text,
  internal_notes text not null default '',
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (professional_id, phone)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  kind text not null default 'booking' check (kind in ('booking','block')),
  client_id uuid references clients(id),
  contact_name text not null default '',
  user_id uuid references auth.users(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  busy tstzrange not null,
  status text not null default 'confirmed' check (status in ('confirmed','completed','no_show','cancelled')),
  notes text not null default '',
  total_cents int not null default 0,
  source text not null default 'online' check (source in ('online','admin')),
  token_hash text unique,
  policy_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (kind = 'block' or client_id is not null),
  -- Garantia final contra horário duplicado, mesmo com pedidos simultâneos.
  constraint appointments_no_overlap
    exclude using gist (professional_id with =, busy with &&) where (status <> 'cancelled')
);
create index on appointments (professional_id, starts_at);

create table appointment_services (
  appointment_id uuid not null references appointments(id) on delete cascade,
  service_id uuid not null references services(id),
  name text not null,
  price_cents int not null,
  duration_minutes int not null,
  primary key (appointment_id, service_id)
);

create table audit_log (
  id bigint generated always as identity primary key,
  appointment_id uuid not null,
  actor uuid,
  action text not null,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);

-- ---------- funções internas ----------

create function is_admin(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid() and professional_id = p) $$;

create function hash_token(t text) returns text language sql immutable as
$$ select encode(sha256(convert_to(t, 'utf8')), 'hex') $$;

-- Soma duração e valor; preparo é o maior; folga posterior é o maior entre limpeza, margem e intervalo geral.
create function service_totals(p uuid, ids uuid[], only_active boolean)
returns table (duration int, prep int, after int, total int)
language plpgsql stable security definer set search_path = public as $$
declare n int; addons int; pro professionals;
begin
  select * into pro from professionals where id = p;
  if coalesce(cardinality(ids), 0) = 0 or cardinality(ids) > 8 then raise exception 'invalid_services'; end if;
  select count(*), count(*) filter (where is_addon) into n, addons from services
   where id = any(ids) and professional_id = p and (not only_active or (active and archived_at is null));
  if n <> cardinality(ids) then raise exception 'invalid_services'; end if;
  if only_active and (addons = n or (not pro.allow_multiple and n - addons > 1)) then
    raise exception 'invalid_services';
  end if;
  return query select sum(duration_minutes)::int, max(prep_minutes)::int,
      greatest(max(cleanup_minutes), max(margin_minutes), pro.min_gap_minutes)::int,
      sum(price_cents)::int
    from services where id = any(ids);
end $$;

-- Horários de início livres em um dia. Única implementação da disponibilidade:
-- a mesma função lista os horários e valida a reserva.
create function free_slots(p uuid, ids uuid[], d date, exclude uuid)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  pro professionals; t record; dow int := extract(dow from d); today date;
begin
  select * into pro from professionals where id = p;
  today := (now() at time zone pro.timezone)::date;
  if d < today or d > today + pro.max_days_ahead then return; end if;
  select * into t from service_totals(p, ids, true);
  if exists (select 1 from services where id = any(ids) and not (dow = any(allowed_weekdays))) then return; end if;
  if exists (select 1 from schedule_exceptions where professional_id = p and kind = 'closed'
             and d between start_date and end_date) then return; end if;

  return query
  with special as (
    select starts, ends from schedule_exceptions
     where professional_id = p and kind = 'special' and d between start_date and end_date
  ), periods as (
    select starts, ends from special
    union all
    select starts, ends from working_hours
     where professional_id = p and weekday = dow and not exists (select 1 from special)
  ), candidates as (
    select (g at time zone pro.timezone) as s
      from periods,
      lateral generate_series(
        d + periods.starts + make_interval(mins => t.prep),
        d + periods.ends - make_interval(mins => t.duration + t.after),
        make_interval(mins => pro.slot_step_minutes)) g
  )
  select distinct c.s from candidates c
   where c.s >= now() + make_interval(hours => pro.min_notice_hours)
     and not exists (
       select 1 from appointments a
        where a.professional_id = p and a.status <> 'cancelled' and a.id is distinct from exclude
          and a.busy && tstzrange(c.s - make_interval(mins => t.prep),
                                  c.s + make_interval(mins => t.duration + t.after)))
   order by 1;
end $$;

create function lock_day(p uuid, s timestamptz) returns void language sql as
$$ select pg_advisory_xact_lock(hashtextextended(p::text || (s at time zone 'UTC')::date::text, 0)) $$;

create function insert_items(a uuid, ids uuid[]) returns void
language sql security definer set search_path = public as $$
  insert into appointment_services
  select a, id, name, price_cents, duration_minutes from services where id = any(ids)
$$;

create function audit_appointment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (appointment_id, actor, action, before, after)
  values (new.id, auth.uid(), tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'token_hash' end,
          to_jsonb(new) - 'token_hash');
  return new;
end $$;
create trigger appointments_audit after insert or update on appointments
  for each row execute function audit_appointment();

-- ---------- API pública (cliente sem login) ----------

create function public_profile()
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple
    from professionals order by created_at limit 1
$$;

create function available_slots(p uuid, ids uuid[], d date) returns setof timestamptz
language sql stable security definer set search_path = public as
$$ select * from free_slots(p, ids, d, null) $$;

-- p_token é gerado no navegador (64 hex). Reenviar o mesmo token não duplica a reserva.
create function book_appointment(
  p uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text,
  p_notes text, p_token text, p_accept boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pro professionals; t record; c clients; a uuid; d date;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_name text := btrim(coalesce(p_name, ''));
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into pro from professionals where id = p;
  if not found then raise exception 'invalid_services'; end if;
  if p_start is null then raise exception 'slot_unavailable'; end if;
  perform lock_day(p, p_start);
  select id into a from appointments where token_hash = hash_token(p_token);
  if found then return a; end if;

  if length(v_name) not between 2 and 80 or v_phone !~ '^[0-9]{10,13}$'
     or length(coalesce(p_notes, '')) > 500 then raise exception 'invalid_data'; end if;
  if p_accept is not true then raise exception 'policy_required'; end if;

  d := (p_start at time zone pro.timezone)::date;
  select * into t from service_totals(p, ids, true);
  if not exists (select 1 from free_slots(p, ids, d, null) s where s = p_start) then
    raise exception 'slot_unavailable';
  end if;

  -- Nunca sobrescreve o cadastro existente com o que veio do formulário público.
  insert into clients (professional_id, name, phone) values (p, v_name, v_phone)
    on conflict (professional_id, phone) do nothing;
  select * into c from clients where professional_id = p and phone = v_phone for update;
  if c.blocked then raise exception 'not_allowed'; end if;
  if (select count(*) from appointments where client_id = c.id and status = 'confirmed' and starts_at > now())
     >= pro.max_open_per_phone then raise exception 'too_many'; end if;

  begin
    insert into appointments (professional_id, client_id, contact_name, user_id, starts_at, ends_at,
                              busy, notes, total_cents, token_hash, policy_accepted_at)
    values (p, c.id, v_name, auth.uid(), p_start, p_start + make_interval(mins => t.duration),
            tstzrange(p_start - make_interval(mins => t.prep), p_start + make_interval(mins => t.duration + t.after)),
            btrim(coalesce(p_notes, '')), t.total, hash_token(p_token), now())
    returning id into a;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  perform insert_items(a, ids);
  return a;
end $$;

create function appointment_json(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
    'name', a.contact_name, 'notes', a.notes, 'total_cents', a.total_cents,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => p.cancel_limit_hours),
    'service_ids', (select jsonb_agg(service_id) from appointment_services where appointment_id = a.id),
    'services', (select jsonb_agg(name order by name) from appointment_services where appointment_id = a.id))
  from professionals p where p.id = a.professional_id
$$;

create function get_appointment(p_token text) returns jsonb
language sql stable security definer set search_path = public as
$$ select appointment_json(a) from appointments a where token_hash = hash_token(p_token) $$;

create function my_appointments() returns setof jsonb
language sql stable security definer set search_path = public as
$$ select appointment_json(a) from appointments a where user_id = auth.uid() order by starts_at desc $$;

create function changeable(p_token text) returns appointments
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where token_hash = hash_token(p_token) for update;
  if not found then raise exception 'not_found'; end if;
  if not (appointment_json(a)->>'can_change')::boolean then raise exception 'too_late'; end if;
  return a;
end $$;

create function cancel_appointment(p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  a := changeable(p_token);
  update appointments set status = 'cancelled' where id = a.id;
end $$;

create function reschedule_slots(p_token text, d date) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where token_hash = hash_token(p_token);
  if not found then return; end if;
  return query select * from free_slots(a.professional_id,
    array(select service_id from appointment_services where appointment_id = a.id), d, a.id);
end $$;

-- Um único UPDATE: o horário antigo só é liberado se o novo for aceito.
create function reschedule_appointment(p_token text, p_start timestamptz) returns void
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
  begin
    update appointments set starts_at = p_start, ends_at = p_start + len,
      busy = tstzrange(p_start - before, p_start + len + after) where id = a.id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
end $$;

-- ---------- ações da profissional ----------

-- Cria ou remarca. Pode furar o expediente (encaixe), mas nunca sobrepor outra reserva.
create function admin_save_booking(
  p uuid, p_id uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_notes text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare t record; c uuid; a uuid;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{10,13}$' or p_start is null then
    raise exception 'invalid_data';
  end if;
  perform lock_day(p, p_start);
  select * into t from service_totals(p, ids, false);
  insert into clients (professional_id, name, phone) values (p, btrim(p_name), v_phone)
    on conflict (professional_id, phone) do update set name = excluded.name returning id into c;
  begin
    if p_id is null then
      insert into appointments (professional_id, client_id, contact_name, starts_at, ends_at, busy, notes, total_cents, source)
      values (p, c, btrim(p_name), p_start, p_start + make_interval(mins => t.duration),
        tstzrange(p_start - make_interval(mins => t.prep), p_start + make_interval(mins => t.duration + t.after)),
        coalesce(p_notes, ''), t.total, 'admin') returning id into a;
    else
      update appointments set client_id = c, contact_name = btrim(p_name), starts_at = p_start,
        ends_at = p_start + make_interval(mins => t.duration),
        busy = tstzrange(p_start - make_interval(mins => t.prep), p_start + make_interval(mins => t.duration + t.after)),
        notes = coalesce(p_notes, ''), total_cents = t.total
      where id = p_id and professional_id = p and kind = 'booking' and status = 'confirmed' returning id into a;
      if a is null then raise exception 'not_found'; end if;
      delete from appointment_services where appointment_id = a;
    end if;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  perform insert_items(a, ids);
  return a;
end $$;

create function admin_block(p uuid, p_start timestamptz, p_end timestamptz, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'invalid_data'; end if;
  perform lock_day(p, p_start);
  begin
    insert into appointments (professional_id, kind, starts_at, ends_at, busy, notes, source)
    values (p, 'block', p_start, p_end, tstzrange(p_start, p_end), coalesce(p_reason, ''), 'admin') returning id into a;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  return a;
end $$;

-- Gera um novo link de gestão (o anterior deixa de valer).
create function admin_new_link(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update appointments set token_hash = hash_token(tok)
   where id = p_id and kind = 'booking' and is_admin(professional_id);
  if not found then raise exception 'not_found'; end if;
  return tok;
end $$;

-- ---------- RLS e permissões ----------

alter table professionals enable row level security;
alter table admins enable row level security;
alter table services enable row level security;
alter table working_hours enable row level security;
alter table schedule_exceptions enable row level security;
alter table clients enable row level security;
alter table appointments enable row level security;
alter table appointment_services enable row level security;
alter table audit_log enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on services to anon, authenticated;
create policy services_public on services for select using (active and archived_at is null);
create policy services_admin on services for all to authenticated
  using (is_admin(professional_id)) with check (is_admin(professional_id));
grant insert, update on services to authenticated;

grant select, update on professionals to authenticated;
create policy pro_admin on professionals for all to authenticated using (is_admin(id)) with check (is_admin(id));

grant select on admins to authenticated;
create policy admins_self on admins for select to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on working_hours, schedule_exceptions to authenticated;
create policy wh_admin on working_hours for all to authenticated
  using (is_admin(professional_id)) with check (is_admin(professional_id));
create policy ex_admin on schedule_exceptions for all to authenticated
  using (is_admin(professional_id)) with check (is_admin(professional_id));

grant select, insert, update on clients to authenticated;
create policy clients_admin on clients for all to authenticated
  using (is_admin(professional_id)) with check (is_admin(professional_id));

-- Horários só mudam pelas funções; direto na tabela, apenas o status.
grant select on appointments to authenticated;
grant update (status) on appointments to authenticated;
create policy appt_admin on appointments for all to authenticated
  using (is_admin(professional_id)) with check (is_admin(professional_id));

grant select on appointment_services, audit_log to authenticated;
create policy items_admin on appointment_services for select to authenticated
  using (exists (select 1 from appointments a where a.id = appointment_id and is_admin(a.professional_id)));
create policy audit_admin on audit_log for select to authenticated
  using (exists (select 1 from appointments a where a.id = appointment_id and is_admin(a.professional_id)));

grant execute on function public_profile(), available_slots(uuid, uuid[], date),
  book_appointment(uuid, uuid[], timestamptz, text, text, text, text, boolean),
  get_appointment(text), cancel_appointment(text), reschedule_slots(text, date),
  reschedule_appointment(text, timestamptz) to anon, authenticated;
grant execute on function is_admin(uuid) to anon, authenticated;
grant execute on function my_appointments(), admin_block(uuid, timestamptz, timestamptz, text),
  admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text), admin_new_link(uuid) to authenticated;
