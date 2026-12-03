-- Vinyl reuses the book columns: author = artist, form = format.
-- Safe to run whether or not the earlier games + vinyl version was run: games go back to the general wishlist first.
update items set collection = null, category = coalesce(category, 'Games') where collection = 'game';

alter table items drop constraint if exists items_collection_check;
alter table items add constraint items_collection_check check (collection in ('book','manga','vinyl'));

update items set collection = 'vinyl', category = null
  where collection is null and lower(trim(category)) in ('vinyl','vinyls','vinil','vinis','vinyl records','records','lp','lps','disco','discos');
