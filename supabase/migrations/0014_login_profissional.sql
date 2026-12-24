-- Acesso da profissional da equipe: vê e cuida só da própria agenda. Execute uma única vez, depois de 0013.
-- Ela NÃO entra em "admins": toda política e função do painel continua recusando essa conta.
begin;

alter table staff add column user_id uuid unique references auth.users(id) on delete set null;
alter table salon_invites add column staff_id uuid references staff(id) on delete cascade;

create or replace function reserved_slug(s text) returns boolean language sql immutable as $$
  select s = any (array['admin', 'agendar', 'agendamento', 'meus-agendamentos', 'privacidade', 'nova-senha', 'auth', 'api',
                        'marca', 'plataforma', 'convite', 'termos', 'icone', 'entrar', 'ajuda', 'minha-agenda'])
$$;

-- A profissional da conta logada. Desativada, perde o acesso.
create function current_staff() returns staff language sql stable security definer set search_path = public as
$$ select s from staff s where s.user_id = auth.uid() and s.active $$;

create function my_staff() returns jsonb language sql stable security definer set search_path = public as
$$ select jsonb_build_object('id', s.id, 'name', s.name) from current_staff() s where s.id is not null $$;

create or replace function my_salon() returns text language sql stable security definer set search_path = public as $$
  select slug from professionals where id = coalesce(
    (select professional_id from admins where user_id = auth.uid() limit 1),
    (select professional_id from current_staff()))
$$;

create function staff_agenda(p_from timestamptz, p_to timestamptz) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare me staff := current_staff();
begin
  if me.id is null then raise exception 'not_allowed'; end if;
  return query
  select jsonb_build_object('id', a.id, 'kind', a.kind, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
      'name', a.contact_name, 'phone', c.phone, 'notes', a.notes, 'total_cents', a.total_cents,
      'waiting_deposit', a.status = 'confirmed' and a.deposit_due is not null, 'team_block', a.block_group is not null,
      'inspiration', a.inspiration,
      'services', coalesce((select jsonb_agg(x.name order by x.name) from appointment_services x where x.appointment_id = a.id), '[]'))
    from appointments a left join clients c on c.id = a.client_id
   where a.staff_id = me.id and a.status <> 'cancelled' and a.starts_at >= p_from and a.starts_at < least(p_to, p_from + interval '32 days')
   order by a.starts_at;
end $$;

-- Só os próprios horários. Bloqueio da equipe toda é do salão.
create function staff_set_status(p_id uuid, p_status text, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare me staff := current_staff();
begin
  if me.id is null then raise exception 'not_allowed'; end if;
  if p_status not in ('confirmed', 'completed', 'no_show', 'cancelled') then raise exception 'invalid_data'; end if;
  update appointments set status = p_status,
    cancel_reason = case when p_status = 'cancelled' then left(btrim(coalesce(p_reason, '')), 300) else cancel_reason end
   where id = p_id and staff_id = me.id and status <> 'cancelled' and block_group is null
     and (kind = 'booking' or p_status = 'cancelled');
  if not found then raise exception 'not_found'; end if;
end $$;

create function staff_block(p_start timestamptz, p_end timestamptz, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me staff := current_staff();
begin
  if me.id is null then raise exception 'not_allowed'; end if;
  if p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '31 days' then raise exception 'invalid_data'; end if;
  perform lock_day(me.professional_id, p_start);
  begin
    insert into appointments (professional_id, staff_id, kind, starts_at, ends_at, busy, notes, source)
    values (me.professional_id, me.id, 'block', p_start, p_end, tstzrange(p_start, p_end), left(coalesce(p_reason, ''), 100), 'admin');
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
end $$;

-- Cancelamento feito pela profissional é do salão, e não da cliente.
create or replace function mark_cancellation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := case when current_setting('app.expiring', true) = '1' then 'system'
                             when is_admin(new.professional_id) or new.staff_id = (select id from current_staff()) then 'admin'
                             else 'client' end;
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null; new.cancel_reason := '';
    if new.status <> 'confirmed' or old.status <> 'confirmed' then new.deposit_due := null; end if;
  end if;
  return new;
end $$;

-- ---------- convite ----------

create function admin_invite_staff(p uuid, p_staff uuid, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p) or not exists (select 1 from staff where id = p_staff and professional_id = p and active) then
    raise exception 'not_allowed';
  end if;
  delete from salon_invites where staff_id = p_staff;
  perform new_invite(p, p_token);
  update salon_invites set staff_id = p_staff where token_hash = hash_token(p_token);
end $$;

create function admin_revoke_staff(p uuid, p_staff uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  delete from salon_invites where staff_id = p_staff and professional_id = p;
  update staff set user_id = null where id = p_staff and professional_id = p;
end $$;

create function invite_is_staff(p_token text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from salon_invites where token_hash = hash_token(p_token) and staff_id is not null) $$;

create or replace function accept_invite(p_token text) returns void language plpgsql security definer set search_path = public as $$
declare v uuid; s uuid;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select professional_id, staff_id into v, s from salon_invites
   where token_hash = hash_token(p_token) and used_at is null and expires_at > now() for update;
  if not found then raise exception 'invite_invalid'; end if;
  if s is null then
    if exists (select 1 from admins where user_id = auth.uid() and professional_id <> v) then raise exception 'already_admin'; end if;
    insert into admins (user_id, professional_id) values (auth.uid(), v) on conflict (user_id) do nothing;
  else
    if exists (select 1 from admins where user_id = auth.uid()) or exists (select 1 from staff where user_id = auth.uid() and id <> s) then
      raise exception 'already_admin';
    end if;
    update staff set user_id = auth.uid() where id = s;
  end if;
  update salon_invites set used_at = now() where token_hash = hash_token(p_token);
end $$;

-- ---------- permissões ----------

revoke execute on function current_staff(), my_staff(), staff_agenda(timestamptz, timestamptz), staff_set_status(uuid, text, text),
  staff_block(timestamptz, timestamptz, text), admin_invite_staff(uuid, uuid, text), admin_revoke_staff(uuid, uuid), invite_is_staff(text)
  from public, anon, authenticated;
grant execute on function invite_is_staff(text) to anon, authenticated;
grant execute on function my_staff(), staff_agenda(timestamptz, timestamptz), staff_set_status(uuid, text, text),
  staff_block(timestamptz, timestamptz, text), admin_invite_staff(uuid, uuid, text), admin_revoke_staff(uuid, uuid) to authenticated;

commit;
