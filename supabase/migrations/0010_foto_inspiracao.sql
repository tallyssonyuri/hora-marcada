-- Foto de inspiração enviada pela cliente (opcional). Fica em um espaço privado. Execute uma única vez.
begin;

alter table appointments add column inspiration text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inspiracoes', 'inspiracoes', false, 1048576, '{image/jpeg}') on conflict (id) do nothing;

-- A profissional só vê e apaga o que está na pasta dela. A cliente envia pelo servidor, com o link secreto.
create policy inspiracoes_admin_ver on storage.objects for select to authenticated
  using (bucket_id = 'inspiracoes' and exists (select 1 from public.admins a
         where a.user_id = auth.uid() and a.professional_id::text = split_part(name, '/', 1) and public.is_admin(a.professional_id)));
create policy inspiracoes_admin_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'inspiracoes' and exists (select 1 from public.admins a
         where a.user_id = auth.uid() and a.professional_id::text = split_part(name, '/', 1) and public.is_admin(a.professional_id)));

-- Onde fica a foto deste link. Só vale para horário confirmado que ainda não aconteceu.
create function inspiration_slot(p_token text) returns text
language sql stable security definer set search_path = public as $$
  select professional_id || '/' || id || '.jpg' from appointments
   where token_hash = hash_token(p_token) and kind = 'booking' and status = 'confirmed' and ends_at > now()
$$;
create function set_inspiration(p_token text, p_has boolean) returns void
language plpgsql security definer set search_path = public as $$
declare path text := inspiration_slot(p_token);
begin
  if path is null then raise exception 'not_allowed'; end if;
  update appointments set inspiration = case when p_has then path else '' end where token_hash = hash_token(p_token);
end $$;
create function inspiration_of(p_token text) returns text
language sql stable security definer set search_path = public as
$$ select inspiration from appointments where token_hash = hash_token(p_token) $$;

-- Excluir os dados da cliente apaga o link; a referência à foto sai junto.
create function clear_inspiration() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.token_hash is null then new.inspiration := ''; end if;
  return new;
end $$;
create trigger appointments_inspiration before update of token_hash on appointments
  for each row execute function clear_inspiration();

revoke execute on function inspiration_slot(text), set_inspiration(text, boolean), inspiration_of(text), clear_inspiration()
  from public, anon, authenticated;
grant execute on function inspiration_slot(text), set_inspiration(text, boolean), inspiration_of(text) to service_role;

commit;
