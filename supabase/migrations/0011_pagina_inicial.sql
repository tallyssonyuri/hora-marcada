-- Logo, fotos e textos da página inicial editáveis no painel (base para atender outras profissionais).
-- Execute uma única vez. Em branco, o trecho correspondente não aparece no site.
begin;

alter table professionals
  add column logo_url text not null default '',
  add column headline text not null default '',
  add column hero_detail_url text not null default '',
  add column gallery text[] not null default '{}' check (cardinality(gallery) <= 8),
  add column about_title text not null default '',
  add column about_text text not null default '',
  add column about_url text not null default '',
  add column space_url text not null default '',
  add column footer_text text not null default '';

create function public_site() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('logo_url', logo_url, 'headline', headline, 'tagline', tagline, 'photo_url', photo_url,
    'hero_detail_url', hero_detail_url, 'gallery', gallery, 'about_title', about_title, 'about_text', about_text,
    'about_url', about_url, 'space_url', space_url, 'footer_text', footer_text)
  from professionals order by created_at limit 1
$$;
revoke execute on function public_site() from public, anon, authenticated;
grant execute on function public_site() to anon, authenticated;

-- Só para a instalação da Gabriella: mantém no ar o que a página já mostrava. Em outras, não altera nada.
update professionals set
  logo_url = '/marca/logo.png',
  headline = 'Nail designer em Diadema',
  tagline = coalesce(nullif(tagline, ''), 'Naturalidade e durabilidade. Escolha o serviço, o dia e o horário.'),
  photo_url = coalesce(nullif(photo_url, ''), '/marca/nude.jpg'),
  hero_detail_url = '/marca/vinho.jpg',
  gallery = '{/marca/branca.jpg,/marca/nude.jpg,/marca/vinho.jpg,/marca/perola.jpg}',
  about_title = 'Atendimento individual',
  about_text = E'Um horário só seu, com atenção à naturalidade e à durabilidade das suas unhas.\n\nO espaço foi preparado com carinho para você relaxar e aproveitar o seu momento.',
  about_url = '/marca/gabriella.jpg',
  space_url = '/marca/espaco.jpg',
  footer_text = 'Vamos cuidar das suas unhas?'
where name = 'Gabriella Marcondes';

commit;
