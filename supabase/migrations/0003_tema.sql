-- Escolha das cores do site. Execute uma única vez, depois de 0002.
begin;

alter table professionals add column theme text not null default 'nude' check (theme in ('nude', 'areia', 'vinho'));

drop function public_profile();
create function public_profile()
returns table (id uuid, name text, phone text, address text, policy_text text, timezone text,
               max_days_ahead int, cancel_limit_hours int, allow_multiple boolean,
               tagline text, instagram text, photo_url text, privacy_text text, theme text)
language sql stable security definer set search_path = public as $$
  select id, name, phone, address, policy_text, timezone, max_days_ahead, cancel_limit_hours, allow_multiple,
         tagline, instagram, photo_url, privacy_text, theme
    from professionals order by created_at limit 1
$$;
revoke execute on function public_profile() from public;
grant execute on function public_profile() to anon, authenticated;

commit;
