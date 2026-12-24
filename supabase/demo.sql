-- Salão de demonstração, com dados inventados, em /demo. Cole no SQL Editor (depois da migração 0018).
-- Pode rodar de novo quando quiser: ele apaga só o salão "demo" e recria, com as datas em torno de hoje.
begin;

do $$
declare
  v uuid; marina uuid; julia uuid; camila uuid; v_staff uuid; v_client uuid; v_appt uuid; v_service services;
  d date; hour time; v_start timestamptz; v_end timestamptz; n int := 0;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  names text[] := array['Ana Beatriz Souza','Bruna Carvalho','Carolina Mendes','Daniela Prado','Eduarda Lima','Fernanda Nogueira',
    'Gabriela Teixeira','Helena Duarte','Isabela Martins','Juliana Freitas','Larissa Campos','Mariana Azevedo','Natália Ribeiro',
    'Patrícia Gomes','Rafaela Castro','Sabrina Moreira','Tatiane Barros','Vanessa Pires','Yasmin Ferreira','Letícia Ramos'];
  clients_ids uuid[] := '{}';
begin
  select id into v from professionals where slug = 'demo';
  if found then
    if v = default_salon() then raise exception 'O endereço "demo" é do salão principal; nada foi alterado.'; end if;
    delete from appointment_services where appointment_id in (select id from appointments where professional_id = v);
    delete from appointments where professional_id = v;
    delete from clients where professional_id = v;
    delete from professionals where id = v;
  end if;

  insert into professionals (name, slug) values ('Studio Aurora', 'demo') returning id into v;
  update professionals set
    phone = '11900000000', address = 'Rua das Acácias, 100 - Jardim Exemplo, São Paulo - SP', instagram = 'studioaurora.demo',
    theme = 'rose', frame = 'arredondado', min_notice_hours = 2, cancel_limit_hours = 24,
    policy_text = E'Este é um salão de demonstração, com dados inventados.\nAvise com 24 horas de antecedência para remarcar ou cancelar.',
    headline = 'Unhas e cuidado em São Paulo', tagline = 'Um horário calmo, feito para você. Escolha o serviço, o dia e com quem.',
    photo_url = '/marca/demo-foto-1.jpg', hero_detail_url = '/marca/demo-foto-2.jpg',
    gallery = '{/marca/demo-foto-3.jpg,/marca/demo-foto-4.jpg,/marca/demo-foto-5.jpg,/marca/demo-foto-2.jpg}',
    about_title = 'Uma equipe, um mesmo cuidado', about_url = '/marca/demo-foto-4.jpg', space_url = '/marca/demo-foto-5.jpg',
    about_text = E'Três profissionais, cada uma com a própria agenda.\n\nVocê escolhe com quem quer ser atendida, ou deixa o sistema encontrar o primeiro horário livre.',
    footer_text = 'Que tal um tempo só seu?'
  where id = v;

  -- A primeira profissional nasce junto com o salão; as outras entram antes dos serviços.
  update staff set name = 'Marina Alves', position = 0 where professional_id = v returning id into marina;
  insert into staff (professional_id, name, position) values (v, 'Júlia Rocha', 1) returning id into julia;
  insert into staff (professional_id, name, position) values (v, 'Camila Torres', 2) returning id into camila;

  insert into services (professional_id, name, description, price_cents, duration_minutes, position, is_addon) values
    (v, 'Manicure', 'Cutilagem e esmaltação tradicional.', 4500, 60, 1, false),
    (v, 'Pedicure', 'Cuidado completo para os pés.', 5000, 60, 2, false),
    (v, 'Esmaltação em gel', 'Brilho que dura mais.', 8000, 60, 3, false),
    (v, 'Alongamento em fibra', 'Comprimento e resistência com acabamento natural.', 16000, 120, 4, false),
    (v, 'Manutenção', 'Para quem já tem alongamento.', 11000, 90, 5, false),
    (v, 'Spa das mãos', 'Esfoliação e hidratação.', 3500, 30, 6, false),
    (v, 'Decoração artística', 'Desenhos feitos à mão, junto com outro serviço.', 2000, 30, 7, true);
  delete from staff_services where staff_id = julia and service_id in (select id from services where professional_id = v and name = 'Alongamento em fibra');
  delete from staff_services where staff_id = camila and service_id in (select id from services where professional_id = v and name = 'Pedicure');

  insert into working_hours (professional_id, weekday, starts, ends)
  select v, w, p.starts::time, p.ends::time from generate_series(2, 6) w, (values ('09:00', '12:00'), ('13:00', '19:00')) p(starts, ends);

  for i in 1 .. array_length(names, 1) loop
    insert into clients (professional_id, name, phone, birthday, promo_optin_at)
    values (v, names[i], '11900000' || lpad(i::text, 3, '0'),
      make_date(1985 + i % 18, case when i <= 3 then extract(month from today)::int else 1 + i % 12 end, 1 + (i * 3) % 27),
      case when i % 2 = 0 or i <= 3 then now() end)
    returning id into v_client;
    clients_ids := clients_ids || v_client;
  end loop;

  -- Dez semanas para trás (faturamento) e duas para a frente (agenda). Horários que não se sobrepõem.
  for d in select g::date from generate_series(today - 70, today + 14, interval '1 day') g where extract(dow from g) between 2 and 6 loop
    foreach v_staff in array array[marina, julia, camila] loop
      foreach hour in array array['09:00', '13:00', '15:30', '17:30']::time[] loop
        n := n + 1;
        continue when (n * 7) % 10 >= case when d > today then 5 else 7 end; -- deixa vagas livres
        select s.* into v_service from services s join staff_services x on x.service_id = s.id
         where x.staff_id = v_staff and not s.is_addon and s.duration_minutes <= case when hour = '17:30' then 90 else 120 end
         order by md5(s.name || n) limit 1;
        v_start := (d + hour) at time zone 'America/Sao_Paulo';
        v_end := v_start + make_interval(mins => v_service.duration_minutes);
        v_client := clients_ids[1 + (n * 3) % array_length(clients_ids, 1)];
        insert into appointments (professional_id, staff_id, client_id, contact_name, starts_at, ends_at, busy, total_cents, source, status)
        select v, v_staff, c.id, c.name, v_start, v_end, tstzrange(v_start, v_end), v_service.price_cents, 'admin',
               case when v_end > now() then 'confirmed' when n % 19 = 0 then 'no_show' else 'completed' end
          from clients c where c.id = v_client
        returning id into v_appt;
        perform insert_items(v_appt, array[v_service.id]);
      end loop;
    end loop;
  end loop;

  -- Retratos ilustrados (não são pessoas reais) e fotos de uso livre: ver docs/fotos-demo.md.
  update staff set photo_url = '/marca/demo-equipe-' || (position + 1) || '.jpg' where professional_id = v;
  update services set image_url = '/marca/demo-serv-' || position || '.jpg' where professional_id = v;
  -- Alguns próximos horários com foto de inspiração. Os arquivos ficam no bucket "inspiracoes", pasta "demo".
  update appointments a set inspiration = 'demo/insp-' || (1 + x.n % 3) || '.jpg'
    from (select id, row_number() over (partition by staff_id order by starts_at) n
            from appointments where professional_id = v and status = 'confirmed') x
   where a.id = x.id and x.n in (1, 3, 5);

  -- Liga as contas de demonstração, se já existirem em Authentication > Users.
  insert into admins (user_id, professional_id) select id, v from auth.users where email = 'demo@exemplo.com'
  on conflict (user_id) do update set professional_id = excluded.professional_id;
  update staff set user_id = (select id from auth.users where email = 'demo-profissional@exemplo.com'), permissions = '{own_revenue,book,team_agenda}'
   where id = julia;
end $$;

commit;

select (select count(*) from clients where professional_id = p.id) clientes,
       (select count(*) from appointments where professional_id = p.id) agendamentos,
       (select count(*) from admins where professional_id = p.id) administradoras,
       (select count(user_id) from staff where professional_id = p.id) profissionais_com_login
  from professionals p where p.slug = 'demo';
