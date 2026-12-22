-- Dados do catálogo da Gabriella (gabriellamarcondesnails.my.canva.site), consultado em 22/12/2026.
-- Execute uma vez no SQL Editor, depois das migrações. Pode repetir sem duplicar.
-- ATENÇÃO: o catálogo não informa as DURAÇÕES. As daqui são estimativas: confirme com ela.
-- O telefone não é alterado: preencha o WhatsApp dela em Ajustes.
begin;

update professionals set
  name = 'Gabriella Marcondes',
  address = 'Rua Adelino Tinti, 48 - Centro, Diadema - SP',
  tagline = 'Sua autoestima elevada através das unhas: naturalidade e durabilidade.',
  instagram = 'gabriellamarcondes_nails',
  policy_text = 'Atendimento individual: o espaço é compacto, por isso evite vir acompanhada.' || chr(10) ||
    'A confirmação do horário é feita com o pagamento de uma taxa de agendamento de R$ 20, descontada do valor do procedimento. Em caso de cancelamento ou não comparecimento, a taxa não é reembolsável.' || chr(10) ||
    'Pagamento: PIX, dinheiro, débito ou crédito (há acréscimo da maquininha).'
where id = '00000000-0000-0000-0000-000000000001';

-- Arquiva os serviços de exemplo (o histórico é preservado).
update services set active = false, archived_at = now()
 where professional_id = '00000000-0000-0000-0000-000000000001' and archived_at is null
   and name in ('Manicure', 'Alongamento em gel', 'Manutenção em gel', 'Nail art', 'Remoção de gel');

insert into services (professional_id, name, description, price_cents, duration_minutes, cleanup_minutes, is_addon, position)
select '00000000-0000-0000-0000-000000000001', v.* from (values
  ('Alongamento em Gel', 'Colocação do alongamento.', 15000, 150, 15, false, 1),
  ('Banho em Gel', 'Camada de gel sobre a unha natural.', 13000, 120, 15, false, 2),
  ('Manutenção', 'Manutenção do gel.', 11000, 120, 15, false, 3),
  ('Esmaltação em Gel', 'Esmaltação com maior durabilidade.', 8500, 60, 15, false, 4),
  ('Remoção', 'Remoção do gel.', 4500, 45, 15, false, 5),
  ('Troca de formato', 'Junto com outro procedimento.', 1000, 15, 0, true, 6)
) v(name, description, price_cents, duration_minutes, cleanup_minutes, is_addon, position)
where not exists (select 1 from services s where s.professional_id = '00000000-0000-0000-0000-000000000001'
                  and s.name = v.name and s.archived_at is null);

commit;
