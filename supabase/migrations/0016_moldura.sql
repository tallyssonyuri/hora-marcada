-- Formato das fotos da página inicial, escolhido no painel. Execute uma única vez, depois de 0015.
begin;

alter table professionals add column frame text not null default 'arco' check (frame in ('arco', 'arredondado', 'reto', 'organico'));

create or replace function public_site(p_slug text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('logo_url', logo_url, 'headline', headline, 'tagline', tagline, 'photo_url', photo_url,
    'hero_detail_url', hero_detail_url, 'gallery', gallery, 'about_title', about_title, 'about_text', about_text,
    'about_url', about_url, 'space_url', space_url, 'footer_text', footer_text, 'frame', frame)
  from professionals where id = salon_id(p_slug)
$$;

commit;
