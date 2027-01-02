-- Base de mentira con la forma de la real: lo que trae Supabase + las tablas que usa la app (versión mínima).
-- El esquema de producción no está en el repositorio; esto reproduce los casos que importan para multi-clínica.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'dueno') then create role dueno nologin bypassrls createrole; end if;
end $$;
grant anon, authenticated, service_role to dueno;
alter schema public owner to dueno;
create schema auth authorization dueno; create schema storage authorization dueno;
do $$ begin execute format('grant create on database %I to dueno', current_database()); end $$;
set role dueno;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public, auth, storage to anon, authenticated, service_role;

create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, anon, service_role;
create policy equipo_archivos on storage.objects for all to authenticated using (true) with check (true);

create table public.perfiles (id uuid primary key references auth.users(id) on delete cascade, nombre_completo text, rol text, username text unique, rut text);
create function public.sesion_verificada() returns boolean language sql stable as $$ select true $$;
create function public.get_my_rol() returns text language sql stable security definer as $$ select rol from public.perfiles where id = auth.uid() $$;

create table public.pacientes (id uuid primary key default gen_random_uuid(), nombre text, apellido text, rut text, activo boolean default true, saldo_a_favor numeric default 0, created_at timestamptz default now());
create table public.citas (id uuid primary key default gen_random_uuid(), paciente_id uuid references public.pacientes(id), profesional_id uuid, inicio timestamp, estado text, modificado_en timestamptz);
create table public.presupuestos (id uuid primary key default gen_random_uuid(), paciente_id uuid references public.pacientes(id), total numeric, estado text, created_at timestamptz default now());
create table public.presupuesto_items (id bigint generated always as identity primary key, presupuesto_id uuid references public.presupuestos(id), profesional_id uuid, estado text, precio numeric);
create table public.evoluciones (id uuid primary key default gen_random_uuid(), paciente_id uuid references public.pacientes(id), texto text);
create table public.pagos (id uuid primary key default gen_random_uuid(), paciente_id uuid references public.pacientes(id), monto numeric, estado text, fecha_pago timestamptz default now());
create table public.profesionales (id uuid primary key default gen_random_uuid(), user_id uuid unique, nombre text, apellido text, activo boolean default true);
create table public.categorias_prestaciones (id uuid primary key default gen_random_uuid(), nombre text unique, tipo_reparto text);
create table public.bancos (id uuid primary key default gen_random_uuid(), nombre text, activo boolean);
create table public.documentos_pacientes (id uuid primary key default gen_random_uuid(), paciente_id uuid references public.pacientes(id), url_archivo text, fecha_subida timestamptz default now());
create table public.auditoria_clinica (id bigserial primary key, usuario_id uuid, accion text, fecha timestamptz default now());
create table public.historial_fichas (id bigserial primary key, tabla text, antes jsonb, ocurrido_en timestamptz default now());
create table public.temp_items (id bigserial primary key, rut text);          -- sin RLS, como las tablas internas que menciona LEEME.txt

-- Triggers que ya existen en la base real (historial inmutable y fecha de modificación)
create function public.guardar_historial_ficha() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin insert into historial_fichas (tabla, antes) values (tg_table_name, to_jsonb(old)); return coalesce(new, old); end $$;
create trigger historial_ficha after update or delete on public.evoluciones for each row execute function public.guardar_historial_ficha();
create function public.marcar_modificado() returns trigger language plpgsql as $$ begin new.modificado_en := now(); return new; end $$;
create trigger modificado before update on public.citas for each row execute function public.marcar_modificado();
create trigger apagado before update on public.citas for each row execute function public.marcar_modificado();
alter table public.citas disable trigger apagado;

do $$ declare t text; begin
  foreach t in array array['perfiles','pacientes','citas','presupuestos','presupuesto_items','evoluciones','pagos','profesionales','categorias_prestaciones','bancos','documentos_pacientes','auditoria_clinica','historial_fichas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy equipo on public.%I for all to authenticated using ((select public.get_my_rol()) is not null) with check ((select public.get_my_rol()) is not null)', t);
  end loop; end $$;
create policy portal_lee on public.profesionales for select to anon using (true);
create policy portal_agenda on public.citas for insert to anon with check (true);

create view public.v_deuda as select p.id, p.nombre, sum(x.total) as total from public.pacientes p join public.presupuestos x on x.paciente_id = p.id group by 1, 2;
create function public.total_pagos() returns numeric language sql security definer as $$ select sum(monto) from public.pagos $$;      -- se salta RLS
create function public.registrar_pago(p_paciente uuid, p_monto numeric) returns uuid language sql security definer as $$ insert into public.pagos (paciente_id, monto, estado) values (p_paciente, p_monto, 'activo') returning id $$;

-- Datos de la clínica actual
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-4000-8000-000000000001', 'admin@dentapro.com', '{"provider":"email"}'), ('a0000000-0000-4000-8000-000000000002', 'dra@dentapro.com', null), ('a0000000-0000-4000-8000-000000000003', 'recepcion@dentapro.com', '{}');
insert into public.perfiles (id, nombre_completo, rol, username) values
  ('a0000000-0000-4000-8000-000000000001', 'Admin Piloto', 'ADMIN', 'admin'), ('a0000000-0000-4000-8000-000000000002', 'Dra Piloto', 'DENTISTA', 'dra'), ('a0000000-0000-4000-8000-000000000003', 'Recepción', 'RECEPCIONISTA', 'recepcion');
insert into public.profesionales (user_id, nombre) select gen_random_uuid(), 'DOC ' || n from generate_series(1, 15) n;
insert into public.pacientes (id, nombre, rut) values ('b0000000-0000-4000-8000-000000000001', 'Paciente Piloto', '1-9');
insert into public.pacientes (nombre, rut) select 'Paciente ' || n, n::text from generate_series(1, 200) n;
insert into public.citas (paciente_id, inicio, estado) select id, now(), 'programada' from public.pacientes;
insert into public.presupuestos (paciente_id, total) select id, 1000 from public.pacientes;
insert into public.presupuesto_items (presupuesto_id, precio) select id, 1000 from public.presupuestos;
insert into public.evoluciones (paciente_id, texto) select id, 'ok' from public.pacientes;
insert into public.pagos (paciente_id, monto) select id, 500 from public.pacientes;
insert into public.categorias_prestaciones (nombre) values ('ENDODONCIA');
insert into public.bancos (nombre) values ('BANCO ESTADO');
insert into public.temp_items (rut) values ('1-9');
insert into storage.objects (bucket_id, name) values ('pacientes_docs', 'b0000000-0000-4000-8000-000000000001/rx.webp'), ('chat', 'adjuntos/viejo.png');
