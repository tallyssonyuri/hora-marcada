-- Data de aniversário da cliente e autorização para promoções. Execute depois do 0007, uma única vez.
begin;

alter table clients add column birthday date check (birthday >= '1900-01-01');
alter table clients add column promo_optin_at timestamptz;

-- Chamada pelo servidor logo depois da reserva. Não troca um aniversário já gravado:
-- quem digita o telefone de outra pessoa não altera o cadastro dela.
create function save_client_marketing(p_token text, p_birthday date, p_optin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_birthday >= current_date then raise exception 'invalid_data'; end if;
  update clients set birthday = coalesce(birthday, p_birthday),
         promo_optin_at = case when p_optin then coalesce(promo_optin_at, now()) else promo_optin_at end
   where id = (select client_id from appointments where token_hash = hash_token(p_token));
end $$;
revoke execute on function save_client_marketing(text, date, boolean) from public, anon, authenticated;
grant execute on function save_client_marketing(text, date, boolean) to service_role;

create or replace function my_contact() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', a.contact_name, 'phone', c.phone, 'birthday', c.birthday)
    from appointments a join clients c on c.id = a.client_id
   where a.user_id = auth.uid()
   order by a.starts_at desc limit 1
$$;

-- A exclusão de dados também apaga o que é novo.
create or replace function admin_erase_client(p_client uuid) returns void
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
    birthday = null, promo_optin_at = null,
    phone = '00' || lpad((floor(random() * 1e11))::bigint::text, 11, '0') where id = p_client;
end $$;

commit;
