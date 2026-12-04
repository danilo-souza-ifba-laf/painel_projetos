begin;
create schema if not exists apoio_eventos;
revoke all on schema apoio_eventos from public, anon, authenticated;
create table if not exists apoio_eventos.registros (
  categoria text not null check(categoria in ('applications','periods','funds','movements','documents','config')),
  id text not null,
  dados jsonb not null,
  primary key(categoria,id)
);
create table if not exists apoio_eventos.controle (
  unico boolean primary key default true check(unico),
  versao bigint not null default 0
);
insert into apoio_eventos.controle(unico) values(true) on conflict do nothing;
alter table apoio_eventos.registros enable row level security;
alter table apoio_eventos.controle enable row level security;

create or replace function public.apoio_ler() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', c.versao, 'records',
    (select coalesce(jsonb_agg(jsonb_build_object('kind',r.categoria,'data',r.dados)), '[]'::jsonb)
     from apoio_eventos.registros r))
  from apoio_eventos.controle c where c.unico;
$$;
create or replace function public.apoio_gravar(esperada bigint, alteracoes jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare nova bigint;
begin
  update apoio_eventos.controle set versao=versao+1
    where unico and versao=esperada returning versao into nova;
  if not found then raise exception using errcode='40001', message='Versão desatualizada'; end if;
  insert into apoio_eventos.registros(categoria,id,dados)
    select item->>'kind',item->>'id',item->'data' from jsonb_array_elements(alteracoes) item
    on conflict(categoria,id) do update set dados=excluded.dados;
  return nova;
end;
$$;
revoke all on function public.apoio_ler(), public.apoio_gravar(bigint,jsonb) from public, anon, authenticated;
grant execute on function public.apoio_ler(), public.apoio_gravar(bigint,jsonb) to service_role;
commit;
