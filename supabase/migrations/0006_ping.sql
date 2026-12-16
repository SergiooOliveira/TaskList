-- For the keep-alive workflow: a query anyone may run that reads no data (the anon key can't read items, by design).
create or replace function public.ping() returns int language sql stable as 'select 1';
grant execute on function public.ping() to anon;
