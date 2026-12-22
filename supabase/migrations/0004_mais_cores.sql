-- Mais opções de cores para o site. Execute uma única vez, depois de 0003.
begin;

alter table professionals drop constraint professionals_theme_check;
alter table professionals add constraint professionals_theme_check
  check (theme in ('nude', 'areia', 'vinho', 'rose', 'caramelo', 'oliva', 'ameixa'));

commit;
