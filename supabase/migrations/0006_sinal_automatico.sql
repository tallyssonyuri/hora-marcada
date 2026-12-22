-- Confirmação automática do sinal pelo Mercado Pago. Execute uma única vez, depois de 0005.
-- Com deposit_auto desligado, o sinal continua sendo conferido à mão, como na 0005.
begin;

alter table professionals add column deposit_auto boolean not null default false;

-- Cobrança Pix de cada reserva. Fica fora de appointments para não encher a auditoria.
create table deposit_charges (
  appointment_id uuid primary key references appointments(id) on delete cascade,
  provider_id text not null unique,
  code text not null,
  qr text not null default '',
  created_at timestamptz not null default now()
);
alter table deposit_charges enable row level security;
revoke all on deposit_charges from anon, authenticated;

create or replace function set_deposit() returns trigger
language plpgsql security definer set search_path = public as $$
declare pro professionals;
begin
  if new.kind <> 'booking' or new.source <> 'online' or new.status <> 'confirmed' then return new; end if;
  select * into pro from professionals where id = new.professional_id;
  if (pro.pix_key <> '' or pro.deposit_auto) and pro.deposit_cents > 0 and new.total_cents > 0 then
    new.deposit_cents := least(pro.deposit_cents, new.total_cents);
    new.deposit_due := now() + make_interval(mins => pro.deposit_minutes);
  end if;
  return new;
end $$;

create or replace function appointment_json(a appointments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
    'name', a.contact_name, 'notes', a.notes, 'total_cents', a.total_cents,
    'can_change', a.status = 'confirmed' and a.starts_at > now() + make_interval(hours => p.cancel_limit_hours),
    'service_ids', (select jsonb_agg(service_id) from appointment_services where appointment_id = a.id),
    'services', (select jsonb_agg(name order by name) from appointment_services where appointment_id = a.id),
    'deposit', case when a.status = 'confirmed' and a.deposit_due is not null then jsonb_build_object(
      'cents', a.deposit_cents, 'due', a.deposit_due, 'claimed', a.deposit_claimed_at is not null,
      'auto', p.deposit_auto, 'pix_key', case when p.deposit_auto then '' else p.pix_key end,
      'code', (select c.code from deposit_charges c where c.appointment_id = a.id),
      'qr', (select c.qr from deposit_charges c where c.appointment_id = a.id)) end)
  from professionals p where p.id = a.professional_id
$$;

-- No modo automático não existe "Já paguei": só o Mercado Pago confirma.
create or replace function claim_deposit(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update appointments a set deposit_claimed_at = coalesce(a.deposit_claimed_at, now())
    from professionals p
   where p.id = a.professional_id and not p.deposit_auto
     and a.token_hash = hash_token(p_token) and a.status = 'confirmed' and a.deposit_due is not null
     and (a.deposit_claimed_at is not null or a.deposit_due >= now());
  if not found then raise exception 'deposit_expired'; end if;
end $$;

create or replace function public_profile()
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean,
               tagline text, instagram text, photo_url text, privacy_text text, theme text,
               deposit_cents int, deposit_minutes int)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple,
         tagline, instagram, photo_url, privacy_text, theme,
         case when pix_key <> '' or deposit_auto then deposit_cents else 0 end, deposit_minutes
    from professionals order by created_at limit 1
$$;

-- ---------- só o servidor do site ----------

-- O que o servidor precisa para gerar ou conferir a cobrança de uma reserva pendente.
create function pending_charge(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'cents', a.deposit_cents, 'due', a.deposit_due, 'name', a.contact_name,
                            'email', a.contact_email, 'provider_id', c.provider_id)
    from appointments a join professionals p on p.id = a.professional_id
    left join deposit_charges c on c.appointment_id = a.id
   where a.token_hash = hash_token(p_token) and p.deposit_auto
     and a.status = 'confirmed' and a.deposit_due > now()
$$;

create function save_charge(p_id uuid, p_provider text, p_code text, p_qr text) returns void
language sql security definer set search_path = public as $$
  insert into deposit_charges (appointment_id, provider_id, code, qr) values (p_id, p_provider, p_code, p_qr)
  on conflict do nothing
$$;

-- Chamada somente depois de o Mercado Pago responder que a cobrança foi paga.
-- Devolve: confirmed, late (pago depois de perder o horário), already, short ou unknown.
create function settle_deposit(p_provider text, p_cents int) returns text
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  perform expire_deposits((select appointment_id from deposit_charges where provider_id = p_provider));
  select x.* into a from appointments x join deposit_charges c on c.appointment_id = x.id
   where c.provider_id = p_provider for update of x;
  if not found then return 'unknown'; end if;
  if a.deposit_paid_at is not null then return 'already'; end if;
  if p_cents is null or p_cents < a.deposit_cents then return 'short'; end if;

  if a.status = 'cancelled' then
    -- Pagou em cima da hora: recupera o horário se ele ainda estiver livre.
    if a.cancelled_by = 'system' and a.starts_at > now() then
      begin
        update appointments set status = 'confirmed', deposit_due = null, deposit_paid_at = now() where id = a.id;
      exception when exclusion_violation then
        update appointments set deposit_paid_at = now() where id = a.id;
        return 'late';
      end;
    else
      update appointments set deposit_paid_at = now() where id = a.id;
      return 'late';
    end if;
  else
    update appointments set deposit_due = null, deposit_claimed_at = null, deposit_paid_at = now() where id = a.id;
  end if;

  if a.contact_email <> '' and a.starts_at > now() then
    insert into notifications (professional_id, appointment_id, audience, type, recipient, dedupe_key)
    values (a.professional_id, a.id, 'client', 'confirmed', a.contact_email, concat_ws(':', a.id, 'client', 'paid'))
    on conflict do nothing;
  end if;
  return 'confirmed';
end $$;

revoke execute on function pending_charge(text), save_charge(uuid, text, text, text), settle_deposit(text, int)
  from public, anon, authenticated;
grant execute on function pending_charge(text), save_charge(uuid, text, text, text), settle_deposit(text, int)
  to service_role;

commit;
