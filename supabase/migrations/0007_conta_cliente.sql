-- Conta opcional da cliente: guardar um horário já marcado e preencher os dados na próxima vez.
-- Execute uma única vez.
begin;

-- Só quem tem o link secreto consegue guardar o horário, e um horário não troca de conta.
create function claim_appointment(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  update appointments set user_id = auth.uid()
   where token_hash = hash_token(p_token) and (user_id is null or user_id = auth.uid());
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- Nome e WhatsApp do horário mais recente da própria conta.
create function my_contact() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', a.contact_name, 'phone', c.phone)
    from appointments a join clients c on c.id = a.client_id
   where a.user_id = auth.uid()
   order by a.starts_at desc limit 1
$$;

revoke execute on function claim_appointment(text), my_contact() from public, anon, authenticated;
grant execute on function claim_appointment(text), my_contact() to authenticated;

commit;
