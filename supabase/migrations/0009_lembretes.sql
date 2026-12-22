-- Lembretes configuráveis: quantas horas antes (até 3) e quais já foram enviados. Execute uma única vez.
begin;

alter table professionals add column reminder_hours int[] not null default '{24}'
  check (cardinality(reminder_hours) <= 3 and 1 <= all(reminder_hours) and 720 >= all(reminder_hours));
alter table appointments add column reminded int[] not null default '{}';

-- Marca o lembrete enviado. Os mais antigos deixam de fazer sentido e são marcados junto.
create function admin_mark_reminder(p_id uuid, p_hours int) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where id = p_id;
  if a.id is null or not is_admin(a.professional_id) then raise exception 'not_allowed'; end if;
  update appointments set reminded = array(
    select unnest(a.reminded)
    union select h from professionals p, unnest(p.reminder_hours) h where p.id = a.professional_id and h >= p_hours
  ) where id = p_id;
end $$;

-- Remarcou: os lembretes valem de novo para o horário novo.
create function reset_reminders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.starts_at <> old.starts_at then new.reminded := '{}'; end if;
  return new;
end $$;
create trigger appointments_reminders before update of starts_at on appointments
  for each row execute function reset_reminders();

-- Usado no alarme do arquivo de agenda que a cliente baixa.
create function public_reminders() returns int[]
language sql stable security definer set search_path = public as
$$ select reminder_hours from professionals order by created_at limit 1 $$;

revoke execute on function admin_mark_reminder(uuid, int), reset_reminders(), public_reminders() from public, anon, authenticated;
grant execute on function admin_mark_reminder(uuid, int) to authenticated;
grant execute on function public_reminders() to anon, authenticated;

commit;
