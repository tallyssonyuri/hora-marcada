-- Painel do dono da plataforma: ver os acessos de cada salão e editar os dados dele. Execute uma única vez, depois de 0016.
-- Não devolve clientes, agenda nem valores dos atendimentos.
begin;

create function owner_salon(p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  return (
    select jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug, 'status', s.status, 'is_default', s.id = default_salon(),
      'phone', s.phone, 'address', s.address, 'instagram', s.instagram, 'notify_email', s.notify_email, 'created_at', s.created_at,
      'access', coalesce((
        select jsonb_agg(x order by x ->> 'role', x ->> 'email') from (
          select jsonb_build_object('user_id', u.id, 'email', coalesce(u.email, ''), 'role', 'admin', 'name', '', 'permissions', '[]'::jsonb,
                   'last_sign_in_at', u.last_sign_in_at, 'me', u.id = auth.uid()) x
            from admins a join auth.users u on u.id = a.user_id where a.professional_id = s.id
          union all
          select jsonb_build_object('user_id', u.id, 'email', coalesce(u.email, ''), 'role', 'staff', 'name', t.name,
                   'permissions', to_jsonb(t.permissions), 'last_sign_in_at', u.last_sign_in_at, 'me', u.id = auth.uid())
            from staff t join auth.users u on u.id = t.user_id where t.professional_id = s.id
        ) all_access), '[]'))
      from professionals s where s.id = p);
end $$;

-- O endereço do salão principal é a raiz do site e não muda.
create function owner_update_salon(p uuid, p_name text, p_slug text, p_phone text, p_address text, p_instagram text, p_notify_email text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(coalesce(p_name, '')); v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_instagram text := btrim(coalesce(p_instagram, '')); v_email text := lower(btrim(coalesce(p_notify_email, '')));
  old professionals;
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  select * into old from professionals where id = p;
  if not found then raise exception 'not_found'; end if;
  if p = default_salon() then v_slug := old.slug; end if;
  if length(v_name) not between 2 and 80 or (v_phone <> '' and v_phone !~ '^[0-9]{10,13}$') or v_instagram !~ '^[A-Za-z0-9_.]{0,60}$'
     or (v_email <> '' and v_email !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$')
     or (v_slug is distinct from old.slug and (v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 40 or reserved_slug(v_slug))) then
    raise exception 'invalid_data';
  end if;
  if v_slug is distinct from old.slug and exists (select 1 from professionals where slug = v_slug) then raise exception 'slug_taken'; end if;
  update professionals set name = v_name, slug = v_slug, phone = v_phone, address = left(btrim(coalesce(p_address, '')), 200),
    instagram = v_instagram, notify_email = v_email where id = p;
end $$;

-- Retira o acesso de uma conta a este salão, seja de administradora ou de profissional. A conta em si continua.
create function owner_remove_access(p uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'not_allowed'; end if;
  delete from admins where professional_id = p and user_id = p_user;
  update staff set user_id = null where professional_id = p and user_id = p_user;
end $$;

revoke execute on function owner_salon(uuid), owner_update_salon(uuid, text, text, text, text, text, text), owner_remove_access(uuid, uuid)
  from public, anon, authenticated;
grant execute on function owner_salon(uuid), owner_update_salon(uuid, text, text, text, text, text, text), owner_remove_access(uuid, uuid)
  to authenticated;

commit;
