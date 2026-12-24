-- Várias profissionais no mesmo salão. Execute uma única vez, depois de 0012.
-- "professionals" continua sendo o salão; "staff" é quem atende nele.
begin;

create table staff (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  name text not null check (length(name) between 2 and 80),
  photo_url text not null default '',
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  unique (id, professional_id)
);
create table staff_services (
  staff_id uuid not null references staff(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  primary key (staff_id, service_id)
);

-- Sem profissional (nulo), o expediente e a folga valem para o salão inteiro.
alter table working_hours add column staff_id uuid,
  add foreign key (staff_id, professional_id) references staff(id, professional_id) on delete cascade;
alter table schedule_exceptions add column staff_id uuid,
  add foreign key (staff_id, professional_id) references staff(id, professional_id) on delete cascade;
alter table appointments add column staff_id uuid, add column block_group uuid,
  add foreign key (staff_id, professional_id) references staff(id, professional_id);

-- Dados atuais: cada salão ganha uma profissional, que faz tudo e fica com a agenda existente.
insert into staff (professional_id, name)
select id, case when length(name) between 2 and 80 then name else 'Profissional' end from professionals;
insert into staff_services select s.id, v.id from staff s join services v on v.professional_id = s.professional_id;
alter table appointments disable trigger user;
update appointments a set staff_id = s.id from staff s where s.professional_id = a.professional_id;
alter table appointments enable trigger user;
alter table appointments alter column staff_id set not null;

-- O horário duplicado passa a ser impedido por profissional, e não mais pelo salão inteiro.
alter table appointments drop constraint appointments_no_overlap;
alter table appointments add constraint appointments_no_overlap
  exclude using gist (staff_id with =, busy with &&) where (status <> 'cancelled');

-- ---------- o que nasce junto ----------

create function first_staff() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into staff (professional_id, name) values (new.id, case when length(new.name) between 2 and 80 then new.name else 'Profissional' end);
  return new;
end $$;
create trigger professionals_staff after insert on professionals for each row execute function first_staff();

-- Serviço novo começa sendo feito por toda a equipe.
create function link_service() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into staff_services select id, new.id from staff where professional_id = new.professional_id on conflict do nothing;
  return new;
end $$;
create trigger services_staff after insert on services for each row execute function link_service();

create function default_staff() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.staff_id is null then
    select id into new.staff_id from staff where professional_id = new.professional_id order by active desc, position, created_at limit 1;
  end if;
  return new;
end $$;
create trigger appointments_staff before insert on appointments for each row execute function default_staff();

-- ---------- disponibilidade ----------

-- Quem está ativa e faz todos os serviços pedidos, na ordem da equipe.
create function team_for(p uuid, ids uuid[]) returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from staff s
   where s.professional_id = p and s.active
     and not exists (select 1 from unnest(ids) i where not exists (select 1 from staff_services x where x.staff_id = s.id and x.service_id = i))
   order by s.position, s.created_at
$$;

-- Horário próprio da profissional, se ela tiver; senão o do salão. Folga do salão vale para todas.
drop function day_periods(uuid, date);
create function day_periods(p uuid, d date, s uuid) returns table (starts time, ends time)
language sql stable security definer set search_path = public as $$
  with ex as (
    select e.kind, e.starts, e.ends, e.staff_id from schedule_exceptions e
     where e.professional_id = p and d between e.start_date and e.end_date and (e.staff_id is null or e.staff_id = s)
  )
  select ex.starts, ex.ends from ex
   where ex.kind = 'special' and not exists (select 1 from ex where kind = 'closed')
     and (ex.staff_id = s or not exists (select 1 from ex where kind = 'special' and staff_id = s))
  union all
  select w.starts, w.ends from working_hours w
   where w.professional_id = p and w.weekday = extract(dow from d)::int and not exists (select 1 from ex)
     and w.staff_id is not distinct from (case when exists (select 1 from working_hours o where o.staff_id = s) then s end)
$$;

drop function free_slots(uuid, uuid[], date, uuid);
create function free_slots(p uuid, ids uuid[], d date, exclude uuid, p_staff uuid default null)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  pro professionals; dow int := extract(dow from d); today date;
  prep interval; len interval; aft interval; wanted uuid := p_staff;
begin
  select * into pro from professionals where id = p;
  if not found or d is null then return; end if;
  today := (now() at time zone pro.timezone)::date;
  if d < today or d > today + pro.max_days_ahead then return; end if;
  if exclude is null then
    select make_interval(mins => t.prep), make_interval(mins => t.duration), make_interval(mins => t.after)
      into prep, len, aft from service_totals(p, ids, true) t;
  else
    -- Na remarcação, sem outra escolha, continua com a mesma profissional.
    select a.starts_at - lower(a.busy), a.ends_at - a.starts_at, upper(a.busy) - a.ends_at, coalesce(p_staff, a.staff_id)
      into prep, len, aft, wanted from appointments a where a.id = exclude;
  end if;
  if exists (select 1 from services where id = any(ids) and not (dow = any(allowed_weekdays))) then return; end if;

  return query
  with candidates as (
    select t.id as staff, (g at time zone pro.timezone) as s
      from team_for(p, ids) t(id),
      lateral day_periods(p, d, t.id) dp,
      lateral generate_series(d + dp.starts + prep, d + dp.ends - (len + aft),
                              make_interval(mins => pro.slot_step_minutes)) g
     where wanted is null or t.id = wanted
  )
  select distinct c.s from candidates c
   where c.s >= now() + make_interval(hours => pro.min_notice_hours)
     and not exists (
       select 1 from appointments a
        where a.staff_id = c.staff and a.status <> 'cancelled' and a.id is distinct from exclude
          and not coalesce(a.deposit_due < now() and a.deposit_claimed_at is null, false)
          and a.busy && tstzrange(c.s - prep, c.s + len + aft))
   order by 1;
end $$;

drop function free_days(uuid, uuid[], date, date, uuid);
create function free_days(p uuid, ids uuid[], d_from date, d_to date, exclude uuid, p_staff uuid default null) returns setof date
language sql stable security definer set search_path = public as $$
  select g::date from generate_series(greatest(d_from, current_date - 1)::timestamp,
                                      least(d_to, d_from + 45)::timestamp, interval '1 day') g
   where exists (select 1 from free_slots(p, ids, g::date, exclude, p_staff))
$$;

drop function available_slots(uuid, uuid[], date);
create function available_slots(p uuid, ids uuid[], d date, p_staff uuid default null) returns setof timestamptz
language sql stable security definer set search_path = public as
$$ select * from free_slots(p, ids, d, null, p_staff) $$;

drop function available_days(uuid, uuid[], date, date);
create function available_days(p uuid, ids uuid[], d_from date, d_to date, p_staff uuid default null) returns setof date
language sql stable security definer set search_path = public as
$$ select * from free_days(p, ids, d_from, d_to, null, p_staff) $$;

-- "Sem preferência": entre as livres, a com menos tempo ocupado no dia; no empate, a ordem da equipe.
create function pick_staff(p uuid, ids uuid[], p_start timestamptz) returns uuid
language sql stable security definer set search_path = public as $$
  select s.id from team_for(p, ids) t(id) join staff s on s.id = t.id join professionals pro on pro.id = p
   where exists (select 1 from free_slots(p, ids, (p_start at time zone pro.timezone)::date, null, s.id) f where f = p_start)
   order by (select coalesce(sum(extract(epoch from upper(a.busy) - lower(a.busy))), 0) from appointments a
              where a.staff_id = s.id and a.status <> 'cancelled' and a.kind = 'booking'
                and (a.starts_at at time zone pro.timezone)::date = (p_start at time zone pro.timezone)::date),
            s.position, s.created_at
   limit 1
$$;

-- ---------- reservas ----------

drop function book_appointment(uuid, uuid[], timestamptz, text, text, text, text, text, boolean, uuid, text);
create function book_appointment(
  p uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_email text,
  p_notes text, p_token text, p_accept boolean, p_user uuid default null, p_source text default '', p_staff uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pro professionals; t record; c clients; a uuid; d date; v_staff uuid := p_staff;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into pro from professionals where id = p;
  if not found then raise exception 'invalid_services'; end if;
  if p_start is null then raise exception 'slot_unavailable'; end if;
  perform lock_day(p, p_start); -- uma reserva por vez no dia: duas "sem preferência" não pegam a mesma vaga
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
  if v_staff is null then
    v_staff := pick_staff(p, ids, p_start);
  elsif not exists (select 1 from free_slots(p, ids, d, null, v_staff) s where s = p_start) then
    v_staff := null;
  end if;
  if v_staff is null then raise exception 'slot_unavailable'; end if;

  -- Nunca sobrescreve o cadastro existente com o que veio do formulário público.
  insert into clients (professional_id, name, phone, email) values (p, v_name, v_phone, nullif(v_email, ''))
    on conflict (professional_id, phone) do nothing;
  select * into c from clients where professional_id = p and phone = v_phone for update;
  if c.blocked then raise exception 'not_allowed'; end if;
  if (select count(*) from appointments where client_id = c.id and status = 'confirmed' and starts_at > now())
     >= pro.max_open_per_phone then raise exception 'too_many'; end if;

  perform set_config('app.token', p_token, true);
  begin
    insert into appointments (professional_id, staff_id, client_id, contact_name, contact_email, user_id, starts_at, ends_at,
                              busy, notes, total_cents, token_hash, policy_accepted_at)
    values (p, v_staff, c.id, v_name, v_email, p_user, p_start, p_start + make_interval(mins => t.duration),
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

drop function reschedule_slots(text, date);
create function reschedule_slots(p_token text, d date, p_staff uuid default null) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare a appointments := by_token(p_token);
begin
  if a.id is null then return; end if;
  return query select * from free_slots(a.professional_id,
    array(select service_id from appointment_services where appointment_id = a.id), d, a.id, p_staff);
end $$;

drop function reschedule_days(text, date, date);
create function reschedule_days(p_token text, d_from date, d_to date, p_staff uuid default null) returns setof date
language plpgsql stable security definer set search_path = public as $$
declare a appointments := by_token(p_token);
begin
  if a.id is null then return; end if;
  return query select * from free_days(a.professional_id,
    array(select service_id from appointment_services where appointment_id = a.id), d_from, d_to, a.id, p_staff);
end $$;

drop function reschedule_appointment(text, timestamptz);
create function reschedule_appointment(p_token text, p_start timestamptz, p_staff uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments; tz text; before interval; after interval; len interval;
begin
  a := changeable(p_token);
  perform lock_day(a.professional_id, p_start);
  select timezone into tz from professionals where id = a.professional_id;
  if p_start is null or not exists (
       select 1 from reschedule_slots(p_token, (p_start at time zone tz)::date, p_staff) s where s = p_start)
  then raise exception 'slot_unavailable'; end if;
  before := a.starts_at - lower(a.busy); len := a.ends_at - a.starts_at; after := upper(a.busy) - a.ends_at;
  perform set_config('app.token', p_token, true);
  begin
    update appointments set starts_at = p_start, ends_at = p_start + len, staff_id = coalesce(p_staff, staff_id),
      busy = tstzrange(p_start - before, p_start + len + after) where id = a.id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  perform set_config('app.token', '', true);
end $$;

-- Trocar de profissional também avisa por e-mail.
create or replace function enqueue_appointment_mail() returns trigger
language plpgsql security definer set search_path = public as $$
declare kind_ text; pro professionals; tok text := nullif(current_setting('app.token', true), '');
begin
  if new.kind <> 'booking' or new.starts_at <= now() then return null; end if;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then kind_ := 'confirmed'; end if;
  elsif old.status = 'confirmed' and new.status = 'cancelled' then kind_ := 'cancelled';
  elsif new.status = 'confirmed' and old.status = 'confirmed' and (new.starts_at <> old.starts_at or new.staff_id <> old.staff_id) then kind_ := 'changed';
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

drop function admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text, text, boolean);
create function admin_save_booking(
  p uuid, p_id uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_email text, p_notes text, p_force boolean,
  p_staff uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare t record; c clients; a uuid; tz text; dur int; tot int; v_end timestamptz; v_busy tstzrange; d date; v_staff uuid; v_old uuid;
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

  select staff_id into v_old from appointments where id = p_id and professional_id = p;
  v_staff := coalesce(p_staff, v_old);
  if v_staff is null then
    select s.id into v_staff from team_for(p, ids) f(id) join staff s on s.id = f.id
     order by exists (select 1 from appointments x where x.staff_id = s.id and x.status <> 'cancelled' and x.busy && v_busy),
              (select count(*) from appointments x where x.staff_id = s.id and x.status <> 'cancelled'
                  and x.starts_at between p_start - interval '12 hours' and p_start + interval '12 hours'),
              s.position, s.created_at limit 1;
  elsif v_staff is distinct from v_old and not exists (select 1 from team_for(p, ids) f(id) where f.id = v_staff) then
    v_staff := null;
  end if;
  if v_staff is null then raise exception 'staff_unavailable'; end if;

  select timezone into tz from professionals where id = p;
  d := (p_start at time zone tz)::date;
  if p_force is not true and not exists (
       select 1 from day_periods(p, d, v_staff) dp
        where lower(v_busy) >= (d + dp.starts) at time zone tz and upper(v_busy) <= (d + dp.ends) at time zone tz) then
    raise exception 'outside_hours';
  end if;

  insert into clients (professional_id, name, phone, email) values (p, btrim(p_name), v_phone, nullif(v_email, ''))
    on conflict (professional_id, phone) do update
      set name = excluded.name, email = coalesce(excluded.email, clients.email) returning * into c;
  begin
    if p_id is null then
      insert into appointments (professional_id, staff_id, client_id, contact_name, contact_email, starts_at, ends_at, busy, notes, total_cents, source)
      values (p, v_staff, c.id, btrim(p_name), v_email, p_start, v_end, v_busy, coalesce(p_notes, ''), tot, 'admin') returning id into a;
      perform insert_items(a, ids);
    else
      update appointments set staff_id = v_staff, client_id = c.id, contact_name = btrim(p_name), contact_email = v_email, starts_at = p_start,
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

-- Sem profissional, o bloqueio vale para a equipe toda: um por agenda, ligados pelo mesmo grupo.
drop function admin_block(uuid, timestamptz, timestamptz, text);
create function admin_block(p uuid, p_start timestamptz, p_end timestamptz, p_reason text, p_staff uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid := case when p_staff is null then gen_random_uuid() end; n int;
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'invalid_data'; end if;
  perform lock_day(p, p_start);
  begin
    insert into appointments (professional_id, staff_id, block_group, kind, starts_at, ends_at, busy, notes, source)
    select p, s.id, g, 'block', p_start, p_end, tstzrange(p_start, p_end), coalesce(p_reason, ''), 'admin'
      from staff s where s.professional_id = p and (case when p_staff is null then s.active else s.id = p_staff end);
    get diagnostics n = row_count;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  if n = 0 then raise exception 'staff_unavailable'; end if;
  return g;
end $$;

-- ---------- equipe ----------

create function admin_save_staff(p uuid, p_id uuid, p_name text, p_photo text, p_active boolean, p_position int, p_services uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := p_id; v_name text := btrim(coalesce(p_name, ''));
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  if length(v_name) not between 2 and 80 or length(coalesce(p_photo, '')) > 500 then raise exception 'invalid_data'; end if;
  if v is null then
    insert into staff (professional_id, name, photo_url, active, position)
    values (p, v_name, coalesce(p_photo, ''), coalesce(p_active, true), coalesce(p_position, 0)) returning id into v;
    -- entra também nos bloqueios da equipe toda que ainda vão acontecer
    insert into appointments (professional_id, staff_id, block_group, kind, starts_at, ends_at, busy, notes, source)
    select distinct on (block_group) professional_id, v, block_group, 'block', starts_at, ends_at, busy, notes, 'admin'
      from appointments where professional_id = p and kind = 'block' and block_group is not null and status <> 'cancelled' and ends_at > now();
  else
    if p_active is false and not exists (select 1 from staff where professional_id = p and active and id <> v) then
      raise exception 'last_staff';
    end if;
    update staff set name = v_name, photo_url = coalesce(p_photo, ''), active = coalesce(p_active, true), position = coalesce(p_position, 0)
     where id = v and professional_id = p;
    if not found then raise exception 'not_found'; end if;
  end if;
  delete from staff_services where staff_id = v;
  insert into staff_services select v, s.id from services s where s.professional_id = p and s.id = any(p_services);
  return v;
end $$;

-- O que a cliente vê da equipe.
create function public_team(p_slug text default null)
returns table (id uuid, name text, photo_url text, service_ids uuid[])
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.photo_url, array(select x.service_id from staff_services x where x.staff_id = s.id)
    from staff s where s.professional_id = salon_id(p_slug) and s.active order by s.position, s.created_at
$$;

-- O nome da profissional só aparece quando o salão tem mais de uma.
create or replace function appointment_json(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
    'name', a.contact_name, 'notes', a.notes, 'total_cents', a.total_cents,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => p.cancel_limit_hours),
    'service_ids', (select jsonb_agg(service_id) from appointment_services where appointment_id = a.id),
    'services', (select jsonb_agg(name order by name) from appointment_services where appointment_id = a.id),
    'staff_id', a.staff_id,
    'staff', case when (select count(*) from staff s where s.professional_id = p.id and s.active) > 1
                  then (select s.name from staff s where s.id = a.staff_id) end,
    'salon', jsonb_build_object('name', p.name, 'path', case when p.id = default_salon() then '' else '/' || p.slug end),
    'deposit', case when a.status = 'confirmed' and a.deposit_due is not null then jsonb_build_object(
      'cents', a.deposit_cents, 'due', a.deposit_due, 'claimed', a.deposit_claimed_at is not null,
      'auto', p.deposit_auto, 'pix_key', case when p.deposit_auto then '' else p.pix_key end,
      'code', (select c.code from deposit_charges c where c.appointment_id = a.id),
      'qr', (select c.qr from deposit_charges c where c.appointment_id = a.id)) end)
  from professionals p where p.id = a.professional_id
$$;

-- ---------- permissões ----------

alter table staff enable row level security;
alter table staff_services enable row level security;
revoke all on staff, staff_services from anon, authenticated;
grant select on staff, staff_services to authenticated;
create policy staff_admin on staff for select to authenticated using (is_admin(professional_id));
create policy staff_services_admin on staff_services for select to authenticated
  using (exists (select 1 from staff s where s.id = staff_id and is_admin(s.professional_id)));

revoke execute on function first_staff(), link_service(), default_staff(), team_for(uuid, uuid[]), day_periods(uuid, date, uuid),
  free_slots(uuid, uuid[], date, uuid, uuid), free_days(uuid, uuid[], date, date, uuid, uuid), available_slots(uuid, uuid[], date, uuid),
  available_days(uuid, uuid[], date, date, uuid), pick_staff(uuid, uuid[], timestamptz),
  book_appointment(uuid, uuid[], timestamptz, text, text, text, text, text, boolean, uuid, text, uuid),
  reschedule_slots(text, date, uuid), reschedule_days(text, date, date, uuid), reschedule_appointment(text, timestamptz, uuid),
  admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text, text, boolean, uuid),
  admin_block(uuid, timestamptz, timestamptz, text, uuid), admin_save_staff(uuid, uuid, text, text, boolean, int, uuid[]),
  public_team(text)
  from public, anon, authenticated;
grant execute on function available_slots(uuid, uuid[], date, uuid), available_days(uuid, uuid[], date, date, uuid),
  reschedule_slots(text, date, uuid), reschedule_days(text, date, date, uuid), reschedule_appointment(text, timestamptz, uuid),
  public_team(text) to anon, authenticated;
grant execute on function admin_save_booking(uuid, uuid, uuid[], timestamptz, text, text, text, text, boolean, uuid),
  admin_block(uuid, timestamptz, timestamptz, text, uuid), admin_save_staff(uuid, uuid, text, text, boolean, int, uuid[])
  to authenticated;
grant execute on function book_appointment(uuid, uuid[], timestamptz, text, text, text, text, text, boolean, uuid, text, uuid) to service_role;

commit;
