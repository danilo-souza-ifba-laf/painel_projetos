-- Execute no SQL Editor de um projeto Supabase. Migração inicial, transacional.
begin;
create schema if not exists catalog_private;
revoke all on schema catalog_private from public, anon, authenticated;

create table public.catalog_managers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.catalog_managers enable row level security;
revoke all on public.catalog_managers from anon, authenticated;

create function public.catalog_is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists(select 1 from public.catalog_managers where user_id=auth.uid());
$$;
revoke all on function public.catalog_is_manager() from public;
grant execute on function public.catalog_is_manager() to anon, authenticated;

create table public.catalog_courses (
  id uuid primary key default gen_random_uuid(),
  emec_code text unique check (emec_code is null or emec_code ~ '^[0-9]{1,12}$'),
  name text not null check (length(trim(name)) between 2 and 180),
  emec_name text check(length(emec_name)<=180),
  campus text not null check(length(trim(campus)) between 2 and 100),
  municipality text not null default '' check(length(municipality)<=100),
  degree text not null check(degree in ('Bacharelado','Licenciatura','Tecnológico','Área Básica de Ingresso (ABI)')),
  modality text not null check(modality in ('Presencial','A distância','Semipresencial')),
  shift text not null default 'A confirmar' check(length(shift) between 1 and 80),
  duration text not null default '' check(length(duration)<=100),
  workload integer check(workload between 1 and 20000),
  description text not null default '' check(length(description)<=10000),
  graduate_profile text not null default '' check(length(graduate_profile)<=10000),
  opportunities text not null default '' check(length(opportunities)<=10000),
  admission text not null default '' check(length(admission)<=5000),
  course_url text not null default '' check(course_url='' or course_url ~ '^https?://[^[:space:]]+$'),
  ppc_url text not null default '' check(ppc_url='' or ppc_url ~ '^https?://[^[:space:]]+$'),
  coordinator_name text not null default '' check(length(coordinator_name)<=150),
  coordinator_email text not null default '' check(coordinator_email='' or coordinator_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  annual_authorized_seats integer check(annual_authorized_seats between 0 and 100000),
  emec_status text not null default '' check(length(emec_status)<=100),
  emec_source_url text not null default '' check(emec_source_url='' or emec_source_url ~ '^https://emec\.mec\.gov\.br(/[^[:space:]]*)?$'),
  emec_checked_at date,
  publication_status text not null default 'draft' check(publication_status in ('draft','published','archived')),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  constraint seats_need_source check(annual_authorized_seats is null or (emec_code is not null and emec_source_url<>'' and emec_checked_at is not null))
);
alter table public.catalog_courses enable row level security;
revoke all on public.catalog_courses from anon, authenticated;
grant select on public.catalog_courses to anon, authenticated;
create policy catalog_public_read on public.catalog_courses for select to anon,authenticated
using(publication_status='published' or (select public.catalog_is_manager()));

create table public.catalog_audit (
  id bigint generated always as identity primary key,
  course_id uuid not null, actor_id uuid, action text not null,
  previous jsonb, current_data jsonb, created_at timestamptz not null default now()
);
alter table public.catalog_audit enable row level security;
revoke all on public.catalog_audit from anon, authenticated;
grant select on public.catalog_audit to authenticated;
create policy catalog_audit_read on public.catalog_audit for select to authenticated using((select public.catalog_is_manager()));

create table public.catalog_imports (
 id uuid primary key default gen_random_uuid(), actor_id uuid, filename text not null,
 inserted integer not null, updated integer not null, unchanged integer not null,
 created_at timestamptz not null default now()
);
alter table public.catalog_imports enable row level security;
revoke all on public.catalog_imports from anon, authenticated;
grant select on public.catalog_imports to authenticated;
create policy catalog_imports_read on public.catalog_imports for select to authenticated using((select public.catalog_is_manager()));

create function catalog_private.audit_course() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' then
   new.revision=old.revision+1;
 end if;
 new.updated_at=now(); new.updated_by=auth.uid();
 insert into public.catalog_audit(course_id,actor_id,action,previous,current_data)
 values(new.id,auth.uid(),TG_OP,case when TG_OP='UPDATE' then to_jsonb(old) else null end,to_jsonb(new));
 return new;
end $$;
create trigger catalog_course_audit before insert or update on public.catalog_courses for each row execute function catalog_private.audit_course();

create function public.catalog_save_course(p_record jsonb, p_expected_revision integer default null)
returns public.catalog_courses language plpgsql security definer set search_path='' as $$
declare r public.catalog_courses; old_record public.catalog_courses;
begin
 if not public.catalog_is_manager() then raise exception 'Acesso restrito a gestores.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(5992026);
 if jsonb_typeof(p_record) is distinct from 'object' then raise exception 'Cadastro inválido.'; end if;
 r=jsonb_populate_record(null::public.catalog_courses,p_record);
 if r.emec_checked_at>current_date then raise exception 'A data de consulta não pode estar no futuro.'; end if;
 if r.id is not null then
   select * into old_record from public.catalog_courses where id=r.id for update;
   if not found then raise exception 'Curso não encontrado.'; end if;
   if p_expected_revision is distinct from old_record.revision then raise exception 'O curso foi alterado por outro gestor. Reabra o cadastro.' using errcode='40001'; end if;
 end if;
 if r.id is null then
   insert into public.catalog_courses(name,campus,degree,modality) values(r.name,r.campus,r.degree,r.modality) returning * into old_record;
   r.id=old_record.id;
 end if;
 update public.catalog_courses set
 emec_code=nullif(r.emec_code,''), name=r.name, emec_name=nullif(r.emec_name,''), campus=r.campus,
 municipality=coalesce(r.municipality,''),degree=r.degree,modality=r.modality,shift=coalesce(nullif(r.shift,''),'A confirmar'),
 duration=coalesce(r.duration,''),workload=r.workload,description=coalesce(r.description,''),graduate_profile=coalesce(r.graduate_profile,''),
 opportunities=coalesce(r.opportunities,''),admission=coalesce(r.admission,''),course_url=coalesce(r.course_url,''),ppc_url=coalesce(r.ppc_url,''),
 coordinator_name=coalesce(r.coordinator_name,''),coordinator_email=coalesce(r.coordinator_email,''),
 annual_authorized_seats=r.annual_authorized_seats,emec_status=coalesce(r.emec_status,''),emec_source_url=coalesce(r.emec_source_url,''),
 emec_checked_at=r.emec_checked_at,publication_status=coalesce(r.publication_status,'draft')
 where id=r.id returning * into r;
 return r;
end $$;
revoke all on function public.catalog_save_course(jsonb,integer) from public;
grant execute on function public.catalog_save_course(jsonb,integer) to authenticated;

-- Prévia e aplicação usam a mesma validação. O lote inteiro é atômico.
create function public.catalog_import_emec(p_items jsonb, p_apply boolean default false, p_expected jsonb default '{}'::jsonb, p_filename text default 'importacao.json')
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; c public.catalog_courses; code text; qty integer; checked date; exists_row boolean;
 n_insert integer=0; n_update integer=0; n_same integer=0; changes jsonb='[]'; snapshot jsonb='{}'; action text;
 seen text[]='{}'; delta jsonb; source_url text; reg_name text; camp text; degree text; modality text; city text; reg_status text; expected_code text;
begin
 if not public.catalog_is_manager() then raise exception 'Acesso restrito a gestores.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(5992026);
 if p_apply is null then raise exception 'Operação inválida.'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Envie uma lista de cursos.'; end if;
 if jsonb_typeof(p_expected) is distinct from 'object' then raise exception 'Prévia inválida.'; end if;
 if jsonb_array_length(p_items) not between 1 and 500 then raise exception 'Envie de 1 a 500 cursos.'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
   if jsonb_typeof(item)<>'object' then raise exception 'Registro inválido.'; end if;
   code=item->>'emec_code';
   if code is null or code !~ '^[0-9]{1,12}$' then raise exception 'Código e-MEC inválido.'; end if;
   if code=any(seen) then raise exception 'Código e-MEC duplicado: %',code; end if;
   seen=array_append(seen,code);
   if item->>'ies_code' is distinct from '599' then raise exception 'Instituição diferente do IFBA no código %.',code; end if;
   if jsonb_typeof(item->'annual_authorized_seats') is distinct from 'number' or (item->>'annual_authorized_seats') !~ '^[0-9]+$' then raise exception 'Vagas anuais inválidas no curso %.',code; end if;
   qty=(item->>'annual_authorized_seats')::integer;
   if qty not between 0 and 100000 then raise exception 'Vagas fora do limite no curso %.',code; end if;
   if coalesce(item->>'emec_checked_at','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data de consulta obrigatória no curso %.',code; end if;
   checked=(item->>'emec_checked_at')::date;
   if checked>current_date then raise exception 'Data de consulta futura no curso %.',code; end if;
   source_url=coalesce(item->>'emec_source_url','');
   if source_url !~ '^https://emec\.mec\.gov\.br(/[^[:space:]]*)?$' then raise exception 'Fonte e-MEC inválida no curso %.',code; end if;
   reg_name=trim(coalesce(item->>'emec_name','')); camp=trim(coalesce(item->>'campus',''));
   degree=coalesce(item->>'degree',''); modality=coalesce(item->>'modality',''); city=coalesce(item->>'municipality',''); reg_status=coalesce(item->>'emec_status','');
   if length(reg_name) not between 2 and 180 or length(camp) not between 2 and 100 or length(city)>100 or length(reg_status)>100 then raise exception 'Nome, campus ou município inválido no curso %.',code; end if;
   if degree not in ('Bacharelado','Licenciatura','Tecnológico','Área Básica de Ingresso (ABI)') or modality not in ('Presencial','A distância','Semipresencial') then raise exception 'Grau/modalidade inválidos no curso %.',code; end if;
   select * into c from public.catalog_courses where emec_code=code for update;
   exists_row=found;
   snapshot=snapshot || jsonb_build_object(code,case when exists_row then to_jsonb(c.revision) else 'null'::jsonb end);
   if p_apply and (not (p_expected ? code) or (p_expected->code) is distinct from (snapshot->code)) then raise exception 'Os dados mudaram após a prévia. Valide novamente o lote.' using errcode='40001'; end if;
   if exists_row then
     if lower(trim(c.campus))<>lower(camp) or c.modality<>modality or c.degree<>degree then raise exception 'Identidade divergente no curso %: confira campus, grau e modalidade antes de importar.',code; end if;
     if c.emec_checked_at is not null and checked<c.emec_checked_at then raise exception 'Consulta mais antiga que o cadastro no curso %.',code; end if;
     delta=jsonb_build_object('emec_name',reg_name,'annual_authorized_seats',qty,'emec_status',reg_status,'emec_source_url',source_url,'emec_checked_at',checked);
     if (to_jsonb(c)->'emec_name') is not distinct from (delta->'emec_name') and c.annual_authorized_seats is not distinct from qty and c.emec_status=reg_status and c.emec_source_url=source_url and c.emec_checked_at=checked then
       action='unchanged'; n_same=n_same+1;
     else
       action='update'; n_update=n_update+1;
       if p_apply then update public.catalog_courses set emec_name=reg_name,annual_authorized_seats=qty,emec_status=reg_status,emec_source_url=source_url,emec_checked_at=checked where id=c.id; end if;
     end if;
   else
     action='insert'; n_insert=n_insert+1;
     if p_apply then insert into public.catalog_courses(emec_code,name,emec_name,campus,municipality,degree,modality,annual_authorized_seats,emec_status,emec_source_url,emec_checked_at)
       values(code,reg_name,reg_name,camp,city,degree,modality,qty,reg_status,source_url,checked); end if;
   end if;
   changes=changes||jsonb_build_array(jsonb_build_object('emec_code',code,'name',reg_name,'campus',camp,'action',action,'previous_seats',case when exists_row then c.annual_authorized_seats else null end,'new_seats',qty));
 end loop;
 if p_apply then insert into public.catalog_imports(actor_id,filename,inserted,updated,unchanged) values(auth.uid(),left(p_filename,200),n_insert,n_update,n_same); end if;
 return jsonb_build_object('inserted',n_insert,'updated',n_update,'unchanged',n_same,'changes',changes,'snapshot',snapshot,'applied',p_apply);
end $$;
revoke all on function public.catalog_import_emec(jsonb,boolean,jsonb,text) from public;
grant execute on function public.catalog_import_emec(jsonb,boolean,jsonb,text) to authenticated;
commit;
