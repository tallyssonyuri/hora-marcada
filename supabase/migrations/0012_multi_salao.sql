-- Vários salões no mesmo site e no mesmo banco (white label). Execute uma única vez, depois de 0011.
-- O salão mais antigo é o principal: os endereços sem nome (/, /agendar) continuam sendo dele.
begin;

-- ---------- salões ----------

-- "Studio Bela Unha" -> "studio-bela-unha"
create function slugify(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(translate(lower(t), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', '-', 'g'), '-')
$$;

-- Nomes que já são endereços do site.
create function reserved_slug(s text) returns boolean language sql immutable as $$
  select s = any (array['admin', 'agendar', 'agendamento', 'meus-agendamentos', 'privacidade', 'nova-senha', 'auth', 'api',
                        'marca', 'plataforma', 'convite', 'termos', 'icone', 'entrar', 'ajuda'])
$$;

alter table professionals
  add column slug text,
  add column status text not null default 'active' check (status in ('active', 'suspended')),
  add column icon_url text not null default '';

update professionals p set slug = case
    when slugify(p.name) = '' or reserved_slug(slugify(p.name))
      or (select count(*) from professionals o where slugify(o.name) = slugify(p.name)) > 1
    then 'salao-' || left(replace(p.id::text, '-', ''), 8)
    else left(slugify(p.name), 40) end;

create function set_slug() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.slug is null then
    new.slug := left(slugify(new.name), 40);
    if new.slug = '' or reserved_slug(new.slug) or exists (select 1 from professionals where slug = new.slug) then
      new.slug := 'salao-' || left(replace(new.id::text, '-', ''), 8);
    end if;
  end if;
  return new;
end $$;
create trigger professionals_slug before insert on professionals for each row execute function set_slug();

alter table professionals
  alter column slug set not null,
  add constraint professionals_slug_unique unique (slug),
  add constraint professionals_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40 and not reserved_slug(slug));

-- A profissional edita o próprio salão, mas endereço e situação são da plataforma.
create function guard_salon() returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') and (new.slug is distinct from old.slug or new.status is distinct from old.status) then
    raise exception 'not_allowed';
  end if;
  return new;
end $$;
create trigger professionals_guard before update on professionals for each row execute function guard_salon();

-- Gabriella: o ícone que o site já usava continua sendo o dela.
update professionals set icon_url = '/marca/icone.png' where name = 'Gabriella Marcondes';

create function default_salon() returns uuid language sql stable security definer set search_path = public as
$$ select id from professionals order by created_at, id limit 1 $$;

-- Sem nome, vale o principal. Nome que não existe não devolve nada.
create function salon_id(p_slug text) returns uuid language sql stable security definer set search_path = public as $$
  select case when p_slug is null then default_salon() else (select id from professionals where slug = p_slug) end
$$;

-- ---------- leituras públicas, agora por salão ----------

drop function public_profile();
create function public_profile(p_slug text default null)
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean,
               tagline text, instagram text, photo_url text, privacy_text text, theme text,
               deposit_cents int, deposit_minutes int, slug text, status text, icon_url text, is_default boolean)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple,
         tagline, instagram, photo_url, privacy_text, theme,
         case when pix_key <> '' or deposit_auto then deposit_cents else 0 end, deposit_minutes,
         slug, status, icon_url, id = default_salon()
    from professionals where id = salon_id(p_slug)
$$;

drop function public_site();
create function public_site(p_slug text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('logo_url', logo_url, 'headline', headline, 'tagline', tagline, 'photo_url', photo_url,
    'hero_detail_url', hero_detail_url, 'gallery', gallery, 'about_title', about_title, 'about_text', about_text,
    'about_url', about_url, 'space_url', space_url, 'footer_text', footer_text)
  from professionals where id = salon_id(p_slug)
$$;

drop function public_reminders();
create function public_reminders(p_slug text default null) returns int[]
language sql stable security definer set search_path = public as
$$ select reminder_hours from professionals where id = salon_id(p_slug) $$;

create function my_salon() returns text language sql stable security definer set search_path = public as
$$ select p.slug from admins a join professionals p on p.id = a.professional_id where a.user_id = auth.uid() $$;

create function salon_of_token(p_token text) returns text language sql stable security definer set search_path = public as
$$ select p.slug from appointments a join professionals p on p.id = a.professional_id where a.token_hash = hash_token(p_token) $$;

-- Os links de cada reserva precisam saber de qual salão ela é.
create or replace function appointment_json(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
    'name', a.contact_name, 'notes', a.notes, 'total_cents', a.total_cents,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => p.cancel_limit_hours),
    'service_ids', (select jsonb_agg(service_id) from appointment_services where appointment_id = a.id),
    'services', (select jsonb_agg(name order by name) from appointment_services where appointment_id = a.id),
    'salon', jsonb_build_object('name', p.name, 'path', case when p.id = default_salon() then '' else '/' || p.slug end),
    'deposit', case when a.status = 'confirmed' and a.deposit_due is not null then jsonb_build_object(
      'cents', a.deposit_cents, 'due', a.deposit_due, 'claimed', a.deposit_claimed_at is not null,
      'auto', p.deposit_auto, 'pix_key', case when p.deposit_auto then '' else p.pix_key end,
      'code', (select c.code from deposit_charges c where c.appointment_id = a.id),
      'qr', (select c.qr from deposit_charges c where c.appointment_id = a.id)) end)
  from professionals p where p.id = a.professional_id
$$;

-- A conta da cliente mostra os horários do salão em que ela está.
drop function my_appointments();
create function my_appointments(p_slug text default null) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select appointment_json(a) from appointments a
   where a.user_id = auth.uid() and (p_slug is null or a.professional_id = salon_id(p_slug))
   order by a.starts_at desc
$$;

-- Salão suspenso não recebe reservas novas pelo site. O que já está marcado continua.
create function block_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'online' and (select status from professionals where id = new.professional_id) = 'suspended' then
    raise exception 'salon_unavailable';
  end if;
  return new;
end $$;
create trigger appointments_suspended before insert on appointments for each row execute function block_suspended();

-- ---------- pagamentos de cada salão ----------

-- Credenciais cifradas pelo servidor do site. Nenhum navegador lê esta tabela.
create table salon_credentials (
  professional_id uuid primary key references professionals(id) on delete cascade,
  mp_token text not null default '',
  mp_webhook_secret text not null default '',
  updated_at timestamptz not null default now()
);
alter table salon_credentials enable row level security;
revoke all on salon_credentials from anon, authenticated;

create function salon_payment(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('token', coalesce(c.mp_token, ''), 'secret', coalesce(c.mp_webhook_secret, ''), 'is_default', p = default_salon())
    from professionals pro left join salon_credentials c on c.professional_id = pro.id where pro.id = p
$$;

create function save_salon_payment(p uuid, p_token text, p_secret text) returns void
language sql security definer set search_path = public as $$
  insert into salon_credentials (professional_id, mp_token, mp_webhook_secret) values (p, p_token, p_secret)
  on conflict (professional_id) do update set updated_at = now(),
    mp_token = case when excluded.mp_token = '' then salon_credentials.mp_token else excluded.mp_token end,
    mp_webhook_secret = case when excluded.mp_webhook_secret = '' then salon_credentials.mp_webhook_secret else excluded.mp_webhook_secret end
$$;

-- De qual salão é a cobrança avisada: a conferência usa a conta dele, nunca a de outro.
create function charge_salon(p_provider text) returns uuid language sql stable security definer set search_path = public as $$
  select a.professional_id from deposit_charges c join appointments a on a.id = c.appointment_id where c.provider_id = p_provider
$$;

create or replace function pending_charge(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'cents', a.deposit_cents, 'due', a.deposit_due, 'name', a.contact_name,
                            'email', a.contact_email, 'provider_id', c.provider_id, 'salon', a.professional_id)
    from appointments a join professionals p on p.id = a.professional_id
    left join deposit_charges c on c.appointment_id = a.id
   where a.token_hash = hash_token(p_token) and p.deposit_auto
     and a.status = 'confirmed' and a.deposit_due > now()
$$;

-- ---------- plataforma ----------

create table platform_owners (user_id uuid primary key references auth.users(id) on delete cascade);
create table salon_billing (
  professional_id uuid primary key references professionals(id) on delete cascade,
  monthly_cents int not null default 0 check (monthly_cents between 0 and 10000000),
  paid_until date,
  notes text not null default '' check (length(notes) <= 1000)
);
-- Convite para entrar no painel de um salão. Do link, o banco guarda só o hash.
create table salon_invites (
  token_hash text primary key,
  professional_id uuid not null references professionals(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table platform_owners enable row level security;
alter table salon_billing enable row level security;
alter table salon_invites enable row level security;
revoke all on platform_owners, salon_billing, salon_invites from anon, authenticated;

create function is_owner_account() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_owners where user_id = auth.uid()) $$;

-- A verificação em duas etapas é obrigatória: sem ela, a conta não faz nada na plataforma.
create function is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select is_owner_account() and coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
$$;

-- Aviso para o próprio salão de que a mensalidade anotada venceu.
create function my_billing_late() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(b.monthly_cents > 0 and (b.paid_until is null or b.paid_until < (now() at time zone p.timezone)::date)), false)
    from admins a join professionals p on p.id = a.professional_id join salon_billing b on b.professional_id = p.id
   where a.user_id = auth.uid()
$$;

create function new_invite(p uuid, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  delete from salon_invites where professional_id = p and (used_at is not null or expires_at < now());
  insert into salon_invites (token_hash, professional_id) values (hash_token(p_token), p);
end $$;

-- Só números de uso: a plataforma não lê dados de clientes.
create function owner_salons() returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  return query select jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'status', p.status, 'created_at', p.created_at, 'is_default', p.id = default_salon(),
    'admins', (select count(*) from admins a where a.professional_id = p.id),
    'bookings', (select count(*) from appointments a where a.professional_id = p.id and a.kind = 'booking' and a.created_at > now() - interval '30 days'),
    'failed_emails', (select count(*) from notifications n where n.professional_id = p.id and n.status = 'failed'),
    'pending_emails', (select count(*) from notifications n where n.professional_id = p.id and n.status = 'pending'),
    'files', (select count(*) from storage.objects o where split_part(o.name, '/', 1) = p.id::text),
    'monthly_cents', coalesce(b.monthly_cents, 0), 'paid_until', b.paid_until, 'notes', coalesce(b.notes, ''))
  from professionals p left join salon_billing b on b.professional_id = p.id order by p.created_at, p.id;
end $$;

create function owner_create_salon(p_name text, p_slug text, p_services jsonb, p_invite text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_name text := btrim(coalesce(p_name, '')); v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  if length(v_name) not between 2 and 80 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 40 or reserved_slug(v_slug) then
    raise exception 'invalid_data';
  end if;
  if exists (select 1 from professionals where slug = v_slug) then raise exception 'slug_taken'; end if;
  insert into professionals (name, slug) values (v_name, v_slug) returning id into v;
  insert into services (professional_id, name, price_cents, duration_minutes, position)
  select v, s.name, s.price_cents, s.duration_minutes, s.position
    from jsonb_to_recordset(coalesce(p_services, '[]')) as s(name text, price_cents int, duration_minutes int, position int);
  perform new_invite(v, p_invite);
  return v;
end $$;

create function owner_invite(p uuid, p_token text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  perform new_invite(p, p_token);
end $$;

create function owner_set_status(p uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  if p = default_salon() then raise exception 'default_salon'; end if;
  update professionals set status = p_status where id = p;
end $$;

create function owner_set_billing(p uuid, p_cents int, p_paid_until date, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  insert into salon_billing (professional_id, monthly_cents, paid_until, notes) values (p, p_cents, p_paid_until, btrim(coalesce(p_notes, '')))
  on conflict (professional_id) do update set monthly_cents = excluded.monthly_cents, paid_until = excluded.paid_until, notes = excluded.notes;
end $$;

-- Apaga o salão e tudo dele. Só depois de suspenso e com o endereço digitado, para não haver engano.
create function owner_delete_salon(p uuid, p_slug text) returns void language plpgsql security definer set search_path = public as $$
declare pro professionals;
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  select * into pro from professionals where id = p;
  if not found or p = default_salon() then raise exception 'default_salon'; end if;
  if pro.status <> 'suspended' or pro.slug is distinct from p_slug then raise exception 'confirm_delete'; end if;
  delete from appointment_services where appointment_id in (select id from appointments where professional_id = p);
  delete from appointments where professional_id = p;
  delete from clients where professional_id = p;
  delete from professionals where id = p;
end $$;

-- ---------- equipe do salão ----------

create function admin_invite(p uuid, p_token text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  perform new_invite(p, p_token);
end $$;

create function admin_team(p uuid) returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin(p) then raise exception 'not_allowed'; end if;
  return query select jsonb_build_object('user_id', a.user_id, 'email', coalesce(u.email, ''), 'me', a.user_id = auth.uid())
    from admins a join auth.users u on u.id = a.user_id where a.professional_id = p order by u.email;
end $$;

create function admin_remove_member(p uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p) or p_user = auth.uid() then raise exception 'not_allowed'; end if;
  delete from admins where professional_id = p and user_id = p_user;
end $$;

create function invite_info(p_token text) returns text language sql stable security definer set search_path = public as $$
  select p.name from salon_invites i join professionals p on p.id = i.professional_id
   where i.token_hash = hash_token(p_token) and i.used_at is null and i.expires_at > now()
$$;

-- O link vale uma vez. Uma conta administra um único salão.
create function accept_invite(p_token text) returns void language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select professional_id into v from salon_invites
   where token_hash = hash_token(p_token) and used_at is null and expires_at > now() for update;
  if not found then raise exception 'invite_invalid'; end if;
  if exists (select 1 from admins where user_id = auth.uid() and professional_id <> v) then raise exception 'already_admin'; end if;
  insert into admins (user_id, professional_id) values (auth.uid(), v) on conflict (user_id) do nothing;
  update salon_invites set used_at = now() where token_hash = hash_token(p_token);
end $$;

-- ---------- permissões ----------

revoke execute on function slugify(text), reserved_slug(text), set_slug(), guard_salon(), default_salon(), salon_id(text),
  public_profile(text), public_site(text), public_reminders(text), my_salon(), salon_of_token(text), my_appointments(text),
  block_suspended(), salon_payment(uuid), save_salon_payment(uuid, text, text), charge_salon(text), is_owner(), new_invite(uuid, text),
  owner_salons(), owner_create_salon(text, text, jsonb, text), owner_invite(uuid, text), owner_set_status(uuid, text),
  owner_set_billing(uuid, int, date, text), owner_delete_salon(uuid, text), admin_invite(uuid, text), admin_team(uuid),
  admin_remove_member(uuid, uuid), invite_info(text), accept_invite(text),
  is_owner_account(), my_billing_late()
  from public, anon, authenticated;

-- A validação do endereço roda com as permissões de quem salva os dados do salão.
grant execute on function reserved_slug(text) to authenticated, service_role;
grant execute on function public_profile(text), public_site(text), public_reminders(text), salon_of_token(text), invite_info(text)
  to anon, authenticated;
grant execute on function my_salon(), my_appointments(text), is_owner(), owner_salons(), owner_create_salon(text, text, jsonb, text),
  owner_invite(uuid, text), owner_set_status(uuid, text), owner_set_billing(uuid, int, date, text), owner_delete_salon(uuid, text),
  admin_invite(uuid, text), admin_team(uuid), admin_remove_member(uuid, uuid), accept_invite(text),
  is_owner_account(), my_billing_late() to authenticated;
grant execute on function salon_payment(uuid), save_salon_payment(uuid, text, text), charge_salon(text) to service_role;

commit;
