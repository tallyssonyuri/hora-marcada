-- Permissões de cada profissional da equipe, escolhidas pela administradora. Execute uma única vez, depois de 0014.
-- Todas começam desligadas.
begin;

alter table staff add column permissions text[] not null default '{}'
  check (permissions <@ array['own_revenue', 'salon_revenue', 'team_agenda', 'book', 'services', 'hours']);

-- Salão da profissional logada, somente se ela tiver a permissão.
create function staff_salon(p_permission text) returns uuid language sql stable security definer set search_path = public as
$$ select s.professional_id from current_staff() s where p_permission = any (s.permissions) $$;

create function admin_set_permissions(p uuid, p_staff uuid, p_permissions text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  update staff set permissions = coalesce(p_permissions, '{}') where id = p_staff and professional_id = p;
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function my_staff() returns jsonb language sql stable security definer set search_path = public as
$$ select jsonb_build_object('id', s.id, 'name', s.name, 'salon', s.professional_id, 'permissions', s.permissions)
     from current_staff() s where s.id is not null $$;

-- ---------- faturamento ----------

-- Linhas para o resumo: as dela (own_revenue) ou as do salão todo (salon_revenue). Sem dados de cliente.
create function staff_report(p_from timestamptz, p_to timestamptz, p_salon boolean) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare me staff := current_staff(); salon uuid := staff_salon(case when p_salon then 'salon_revenue' else 'own_revenue' end);
begin
  if salon is null then raise exception 'not_allowed'; end if;
  return query
  select jsonb_build_object('staff', s.name, 'status', a.status, 'starts_at', a.starts_at, 'ends_at', a.ends_at,
      'total_cents', a.total_cents, 'client_id', a.client_id,
      'appointment_services', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'price_cents', x.price_cents))
                                          from appointment_services x where x.appointment_id = a.id), '[]'))
    from appointments a join staff s on s.id = a.staff_id
   where a.professional_id = salon and a.kind = 'booking' and (p_salon or a.staff_id = me.id)
     and a.starts_at >= p_from and a.starts_at < least(p_to, p_from + interval '93 days')
   order by a.starts_at;
end $$;

-- ---------- agenda das colegas ----------

-- Só leitura: horário, cliente e serviço. Telefone, observações e fotos não saem.
create function staff_team_agenda(p_from timestamptz, p_to timestamptz) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare salon uuid := staff_salon('team_agenda'); me staff := current_staff();
begin
  if salon is null then raise exception 'not_allowed'; end if;
  return query
  select jsonb_build_object('id', a.id, 'staff', s.name, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'name', a.contact_name,
      'services', coalesce((select jsonb_agg(x.name order by x.name) from appointment_services x where x.appointment_id = a.id), '[]'))
    from appointments a join staff s on s.id = a.staff_id
   where a.professional_id = salon and a.staff_id <> me.id and a.status <> 'cancelled'
     and a.starts_at >= p_from and a.starts_at < least(p_to, p_from + interval '32 days')
   order by a.starts_at, s.position;
end $$;

-- ---------- serviços e valores ----------

create policy services_staff_read on services for select to authenticated using (professional_id = staff_salon('services'));
create policy services_staff_insert on services for insert to authenticated with check (professional_id = staff_salon('services'));
create policy services_staff_update on services for update to authenticated
  using (professional_id = staff_salon('services')) with check (professional_id = staff_salon('services'));

-- ---------- próprio expediente e folgas ----------

create policy wh_staff on working_hours for all to authenticated
  using (professional_id = staff_salon('hours') and staff_id = (select (my_staff() ->> 'id')::uuid))
  with check (professional_id = staff_salon('hours') and staff_id = (select (my_staff() ->> 'id')::uuid));
create policy ex_staff on schedule_exceptions for all to authenticated
  using (professional_id = staff_salon('hours') and staff_id = (select (my_staff() ->> 'id')::uuid))
  with check (professional_id = staff_salon('hours') and staff_id = (select (my_staff() ->> 'id')::uuid));

-- ---------- marcar horários ----------

create or replace function admin_save_booking(
  p uuid, p_id uuid, ids uuid[], p_start timestamptz, p_name text, p_phone text, p_email text, p_notes text, p_force boolean,
  p_staff uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare t record; c clients; a uuid; tz text; dur int; tot int; v_end timestamptz; v_busy tstzrange; d date; v_staff uuid; v_old uuid;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  -- Com a permissão "book", a profissional cria horários novos, só na própria agenda e dentro do expediente.
  if not (is_admin(p) or (p_id is null and p_force is not true
      and coalesce(staff_salon('book') = p and p_staff = (select id from current_staff()), false))) then
    raise exception 'not_allowed';
  end if;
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

revoke execute on function staff_salon(text), admin_set_permissions(uuid, uuid, text[]),
  staff_report(timestamptz, timestamptz, boolean), staff_team_agenda(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function staff_salon(text), admin_set_permissions(uuid, uuid, text[]),
  staff_report(timestamptz, timestamptz, boolean), staff_team_agenda(timestamptz, timestamptz) to authenticated;

commit;
