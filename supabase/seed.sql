-- DADOS DE EXEMPLO. Troque nome, telefone, preços e durações pelos reais no painel.
insert into professionals (id, name, phone, address, policy_text) values
('00000000-0000-0000-0000-000000000001', 'Studio Exemplo', '5511999999999', 'Rua Exemplo, 100 - Centro',
 'Tolerância de 15 minutos de atraso. Cancelamentos e remarcações até 24 horas antes.');

insert into services (professional_id, name, description, price_cents, duration_minutes, cleanup_minutes, is_addon, position) values
('00000000-0000-0000-0000-000000000001', 'Manicure', 'Cutilagem e esmaltação.', 4000, 60, 15, false, 1),
('00000000-0000-0000-0000-000000000001', 'Alongamento em gel', 'Aplicação completa.', 15000, 150, 15, false, 2),
('00000000-0000-0000-0000-000000000001', 'Manutenção em gel', 'Até 25 dias após a aplicação.', 9000, 90, 15, false, 3),
('00000000-0000-0000-0000-000000000001', 'Nail art', 'Decoração nas unhas.', 2000, 30, 0, true, 4),
('00000000-0000-0000-0000-000000000001', 'Remoção de gel', 'Antes de uma nova aplicação.', 3000, 30, 0, true, 5);

insert into working_hours (professional_id, weekday, starts, ends)
select '00000000-0000-0000-0000-000000000001', d, t.s, t.e
from generate_series(2, 6) d, (values ('09:00'::time, '12:00'::time), ('13:00'::time, '18:00'::time)) t(s, e);
