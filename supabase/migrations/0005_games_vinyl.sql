-- Games and vinyl reuse the book columns: author = studio / artist, form = platform / format.
alter table items drop constraint if exists items_collection_check;
alter table items add constraint items_collection_check check (collection in ('book','manga','game','vinyl'));

update items set collection = 'game', category = null
  where collection is null and lower(trim(category)) in ('game','games','jogo','jogos','videogame','videogames');
update items set collection = 'vinyl', category = null
  where collection is null and lower(trim(category)) in ('vinyl','vinyls','vinil','vinis','vinyl records','records','lp','lps','disco','discos');
