-- =====================================================================================================
-- 03 · Aislamiento por clínica (RLS con claims del JWT), roles, límites del plan y registro de clínicas
-- -----------------------------------------------------------------------------------------------------
-- Cómo funciona
--   1. Cada usuario lleva en su token (auth.users.raw_app_meta_data) su clinic_id y su role.
--      Los escribe la base desde "perfiles"; el usuario no los puede editar.
--   2. Las políticas comparan esos datos con la columna clinic_id, en memoria: sin JOIN ni subconsultas a tablas.
--      El (select …) hace que Postgres lo calcule UNA vez por consulta y no una vez por fila.
--   3. Las políticas nuevas son RESTRICTIVE: se SUMAN a las que ya tienes (rol, dos pasos). Nada de lo que hoy
--      está prohibido queda permitido, y nada se borra.
--
-- Entre 03 y 04 la app se ve vacía (las filas aún no tienen clínica): ejecutar 04 inmediatamente después.
-- Idempotente.
-- =====================================================================================================
begin;
set local lock_timeout = '15s';
set local statement_timeout = '30min';

-- ---------- Roles: los de la app (perfiles.rol) → los del SaaS (claim "role") ----------
-- ASISTENTE no estaba en los tres roles pedidos; se mantiene como cuarto rol para no darle permisos de más.
create or replace function saas.rol_saas(p_rol text) returns text
language sql immutable set search_path = '' as $$
  select case upper(coalesce(p_rol, ''))
           when 'ADMIN' then 'CLINIC_ADMIN' when 'DENTISTA' then 'PROFESSIONAL'
           when 'RECEPCIONISTA' then 'RECEPTIONIST' when 'ASISTENTE' then 'ASSISTANT' end
$$;

-- ---------- Claims del JWT ----------
create or replace function saas.sincronizar_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'clinic_id' - 'role' where id = old.id;
    return old;
  end if;
  update auth.users u
     set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
                             || jsonb_build_object('clinic_id', new.clinic_id, 'role', saas.rol_saas(new.rol))
   where u.id = new.id
     and (u.raw_app_meta_data ->> 'clinic_id' is distinct from new.clinic_id::text
       or u.raw_app_meta_data ->> 'role' is distinct from saas.rol_saas(new.rol));
  return new;
end $$;
drop trigger if exists zz_saas_claims on public.perfiles;
create trigger zz_saas_claims after insert or delete or update of rol, clinic_id on public.perfiles
  for each row execute function saas.sincronizar_claims();

-- Nadie se sube de rol a sí mismo desde el navegador
create or replace function saas.proteger_rol() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon')
     and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'CLINIC_ADMIN'
     and (tg_op = 'INSERT' or new.rol is distinct from old.rol) then
    raise exception 'Solo administración puede asignar roles' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists zz_saas_rol on public.perfiles;
create trigger zz_saas_rol before insert or update of rol on public.perfiles for each row execute function saas.proteger_rol();

-- ---------- Un registro no puede apuntar a un paciente o presupuesto de otra clínica ----------
create or replace function saas.validar_padre() returns trigger           -- argumentos: columna, tabla, tipo del id
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_clinica uuid;
begin
  execute format('select ($1).%I::text', tg_argv[0]) into v_id using new;
  if v_id is null or new.clinic_id is null then return new; end if;
  execute format('select clinic_id from public.%I where id = ($1)::%s', tg_argv[1], tg_argv[2]) into v_clinica using v_id;
  if v_clinica is not null and v_clinica <> new.clinic_id then
    raise exception 'El registro relacionado pertenece a otra clínica' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- Bloqueo suave: sin suscripción se puede ver y descargar todo, pero no crear ni editar ----------
-- Una sola revisión por instrucción (no por fila). El servidor (service_role) no pasa por aquí.
create or replace function saas.exigir_suscripcion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_clinica uuid;
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    v_clinica := (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid;
    if v_clinica is not null and not saas.puede_escribir(v_clinica) then
      raise exception 'SUSCRIPCION_VENCIDA' using errcode = 'P0001',
        detail = 'La clínica no tiene una suscripción activa.', hint = 'Activa un plan para volver a crear y editar. Tus datos siguen disponibles.';
    end if;
  end if;
  return null;
end $$;

-- ---------- Límites del plan (última barrera: también valen para el servidor) ----------
create or replace function saas.limite_profesionales() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_usados int;
begin
  if new.activo is not true or new.clinic_id is null or (tg_op = 'UPDATE' and old.activo is true) then return new; end if;
  -- El "for update" pone en fila dos altas simultáneas: así no se pasan del límite entre las dos
  select p.max_profesionales into v_max from public.clinics c join public.plans p on p.id = c.plan_id where c.id = new.clinic_id for update of c;
  if v_max is null then return new; end if;
  select count(*) into v_usados from public.profesionales where clinic_id = new.clinic_id and activo is true and id is distinct from new.id;
  if v_usados >= v_max then
    raise exception 'LIMITE_PLAN:profesionales:%', v_max using errcode = 'P0001', hint = 'Mejora tu plan para agregar más profesionales.';
  end if;
  return new;
end $$;

create or replace function saas.limite_sucursales() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_usadas int;
begin
  if not new.activa or (tg_op = 'UPDATE' and old.activa) then return new; end if;
  select p.max_sucursales into v_max from public.clinics c join public.plans p on p.id = c.plan_id where c.id = new.clinic_id for update of c;
  if v_max is null then return new; end if;
  select count(*) into v_usadas from public.sucursales where clinic_id = new.clinic_id and activa and id <> new.id;
  if v_usadas >= v_max then
    raise exception 'LIMITE_PLAN:sucursales:%', v_max using errcode = 'P0001', hint = 'Mejora tu plan para agregar más sucursales.';
  end if;
  return new;
end $$;

-- "zz_": después de aa_saas_clinica, cuando la fila ya tiene su clínica
do $$ begin
  if to_regclass('public.profesionales') is not null then
    drop trigger if exists zz_saas_limite on public.profesionales;
    create trigger zz_saas_limite before insert or update of activo on public.profesionales for each row execute function saas.limite_profesionales();
  end if;
end $$;
drop trigger if exists zz_saas_limite on public.sucursales;
create trigger zz_saas_limite before insert or update of activa on public.sucursales for each row execute function saas.limite_sucursales();
drop trigger if exists saas_suscripcion on public.sucursales;
create trigger saas_suscripcion before insert or update or delete on public.sucursales for each statement execute function saas.exigir_suscripcion();

-- ---------- Aislar una tabla ----------
create or replace function saas.aislar_tabla(p_tabla regclass) returns void
language plpgsql set search_path = '' as $$
declare
  v_nombre text := (select relname from pg_catalog.pg_class where oid = p_tabla);
  v_padre  record;
  v_tipo   text;
begin
  -- Tabla que hoy no tiene RLS: cualquiera con la clave pública la puede leer. Se enciende RLS y se mantiene el
  -- acceso que ya había (ahora limitado a la clínica), para no cortar nada que hoy funcione. Queda avisado.
  if not (select relrowsecurity from pg_catalog.pg_class where oid = p_tabla) then
    execute format('alter table %s enable row level security', p_tabla);
    insert into saas.cambios values ('rls_encendido', v_nombre) on conflict do nothing;
    execute format('create policy saas_acceso_previo on %s for all to authenticated using (true) with check (true)', p_tabla);
    if has_table_privilege('anon', p_tabla, 'select') or has_table_privilege('anon', p_tabla, 'insert') then
      execute format('create policy saas_acceso_previo_anon on %s for all to anon using (true) with check (true)', p_tabla);
      raise warning 'REVISAR: "%" no tenía RLS y sigue abierta a visitantes sin sesión (solo filas de la clínica piloto)', v_nombre;
    end if;
  end if;

  execute format('drop policy if exists saas_aislamiento on %s', p_tabla);
  execute format($p$create policy saas_aislamiento on %s as restrictive for all to authenticated
    using      (clinic_id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid))
    with check (clinic_id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid))$p$, p_tabla);

  -- Visitantes del portal de agendamiento: solo la clínica piloto
  execute format('drop policy if exists saas_aislamiento_anon on %s', p_tabla);
  execute format($p$create policy saas_aislamiento_anon on %s as restrictive for all to anon
    using (clinic_id = (select saas.clinica_por_defecto())) with check (clinic_id = (select saas.clinica_por_defecto()))$p$, p_tabla);

  for v_padre in select * from (values ('paciente_id', 'pacientes'), ('presupuesto_id', 'presupuestos')) as x(columna, tabla) loop
    execute format('drop trigger if exists %I on %s', 'zz_saas_' || v_padre.columna, p_tabla);
    continue when to_regclass('public.' || v_padre.tabla) is null or not saas.tiene_columna(p_tabla, v_padre.columna);
    select format_type(a.atttypid, null) into v_tipo from pg_catalog.pg_attribute a
     where a.attrelid = ('public.' || v_padre.tabla)::regclass and a.attname = 'id';
    continue when v_tipo is null;
    execute format('create trigger %I before insert or update of %I on %s for each row execute function saas.validar_padre(%L, %L, %L)',
                   'zz_saas_' || v_padre.columna, v_padre.columna, p_tabla, v_padre.columna, v_padre.tabla, v_tipo);
  end loop;
end $$;

do $$
declare t regclass; n int := 0;
begin
  for t in select * from saas.tablas_operativas() loop perform saas.aislar_tabla(t); n := n + 1; end loop;
  raise notice 'Aislamiento activo en % tablas', n;
end $$;

-- ---------- Bloqueo suave: lo que se crea o edita en el trabajo diario ----------
-- Quedan libres la auditoría, los accesos a fichas, el chat y el perfil: se necesitan para poder seguir viendo.
do $$
declare t text;
begin
  foreach t in array array[
    'citas', 'bloqueos_agenda', 'disponibilidad_profesional', 'lista_espera', 'pacientes', 'antecedentes', 'evoluciones',
    'odontogramas', 'periodontogramas', 'presupuestos', 'presupuesto_items', 'atenciones_realizadas', 'recetas',
    'documentos_clinicos', 'documentos_pacientes', 'paciente_consentimientos', 'rx_hallazgos', 'scanners', 'pagos', 'pagos_dentalink',
    'devoluciones', 'egresos', 'sesiones_caja', 'liquidaciones', 'profesionales', 'especialidades', 'convenios', 'bancos',
    'prestaciones', 'categorias_prestaciones', 'plantillas', 'plantilla_items', 'consentimientos', 'documentos_plantillas',
    'documentos_categorias', 'laboratorios', 'laboratorio_prestaciones', 'inventario_productos', 'inventario_movimientos',
    'seguimiento_contactos', 'solicitudes'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('drop trigger if exists saas_suscripcion on public.%I', t);
    execute format('create trigger saas_suscripcion before insert or update or delete on public.%I for each statement execute function saas.exigir_suscripcion()', t);
  end loop;
end $$;

-- ---------- Roles en la base: la configuración de la clínica la cambia solo CLINIC_ADMIN ----------
-- Son las tablas que la app edita únicamente dentro de /administracion. Solo limita escrituras; leer sigue igual.
do $$
declare t text; op text; v_regla text := $r$(select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN'$r$;
begin
  foreach t in array array['bancos', 'especialidades', 'convenios', 'laboratorios', 'laboratorio_prestaciones', 'documentos_categorias',
                           'documentos_plantillas', 'consentimientos', 'categorias_prestaciones', 'liquidaciones'] loop
    continue when to_regclass('public.' || t) is null;
    foreach op in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', 'saas_solo_admin_' || op, t);
      execute format('create policy %I on public.%I as restrictive for %s to authenticated %s', 'saas_solo_admin_' || op, t, op,
                     case when op = 'insert' then format('with check (%s)', v_regla) else format('using (%s)', v_regla) end);
    end loop;
  end loop;
  if to_regclass('public.devoluciones') is not null then
    drop policy if exists saas_caja_insert on public.devoluciones;
    create policy saas_caja_insert on public.devoluciones as restrictive for insert to authenticated
      with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('CLINIC_ADMIN', 'RECEPTIONIST'));
  end if;
end $$;

-- ---------- Tablas del SaaS ----------
-- Lectura: lo de mi clínica. Los datos de la pasarela de pago (stripe_*) no salen al navegador.
grant select on public.plans to authenticated;
grant select (id, name, slug, tax_id, email, phone, address, plan_id, subscription_status, trial_ends_at, current_period_end,
              past_due_since, cancel_at_period_end, onboarding_completed, settings, created_at) on public.clinics to authenticated;
-- Plan, estado y fechas los cambia solo el servidor (pagos): el administrador edita los datos de su clínica y nada más
grant update (name, tax_id, email, phone, address, onboarding_completed, settings) on public.clinics to authenticated;
grant select, insert, update, delete on public.sucursales to authenticated;

drop policy if exists planes_visibles on public.plans;
create policy planes_visibles on public.plans for select to authenticated using (true);
drop policy if exists mi_clinica on public.clinics;
create policy mi_clinica on public.clinics for select to authenticated using (id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid));
drop policy if exists admin_edita_clinica on public.clinics;
create policy admin_edita_clinica on public.clinics for update to authenticated
  using      (id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid) and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN')
  with check (id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid) and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN');
drop policy if exists equipo_ve_sucursales on public.sucursales;
create policy equipo_ve_sucursales on public.sucursales for select to authenticated using (clinic_id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid));
drop policy if exists admin_gestiona_sucursales on public.sucursales;
create policy admin_gestiona_sucursales on public.sucursales for all to authenticated
  using      (clinic_id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid) and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN')
  with check (clinic_id = (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid) and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN');

-- La verificación en dos pasos que ya existe también protege los cambios a la clínica
do $$
declare t text;
begin
  if to_regprocedure('public.sesion_verificada()') is null then return; end if;
  foreach t in array array['clinics', 'sucursales'] loop
    execute format('drop policy if exists exige_dos_pasos on public.%I', t);
    execute format('create policy exige_dos_pasos on public.%I as restrictive for update to authenticated using ((select public.sesion_verificada())) with check ((select public.sesion_verificada()))', t);
  end loop;
end $$;

-- ---------- Vistas ----------
-- Una vista normal lee con los permisos de su dueño y se salta RLS: mostraría datos de todas las clínicas.
-- Con security_invoker lee con los permisos de quien pregunta.
do $$
declare v record;
begin
  for v in select c.oid::regclass as vista, c.relname from pg_catalog.pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
              and coalesce(array_to_string(c.reloptions, ','), '') !~ 'security_invoker=(true|on|1)'
              and not exists (select 1 from pg_catalog.pg_depend d where d.objid = c.oid and d.deptype = 'e') loop
    execute format('alter view %s set (security_invoker = true)', v.vista);
    insert into saas.cambios values ('vista_invoker', v.relname) on conflict do nothing;
  end loop;
end $$;

-- ---------- Archivos (Storage) ----------
-- Dos formas de ruta: "<clinic_id>/…" (las nuevas) y "<paciente_id>/…" (fichas). Lo que no calza con ninguna es
-- un archivo antiguo y pertenece a la clínica piloto.
create or replace function saas.archivo_de_clinica(p_nombre text, p_clinica uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_carpeta text := split_part(p_nombre, '/', 1); v_de uuid;
begin
  if p_clinica is null then return false; end if;
  if v_carpeta = p_clinica::text then return true; end if;
  if v_carpeta ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if exists (select 1 from public.clinics where id = v_carpeta::uuid) then return false; end if;
    if to_regclass('public.pacientes') is not null then
      execute 'select clinic_id from public.pacientes where id = ($1)::uuid' into v_de using v_carpeta;
      if v_de is not null then return v_de = p_clinica; end if;
    end if;
  end if;
  return p_clinica = (select clinica_por_defecto from saas.config);
end $$;

do $$ begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('logos_clinicas', 'logos_clinicas', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
  on conflict (id) do nothing;

  drop policy if exists saas_archivos_clinica on storage.objects;
  create policy saas_archivos_clinica on storage.objects as restrictive for all to authenticated
    using      (saas.archivo_de_clinica(name, (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid)))
    with check (saas.archivo_de_clinica(name, (select (auth.jwt() -> 'app_metadata' ->> 'clinic_id')::uuid)));
  drop policy if exists saas_archivos_anon on storage.objects;
  create policy saas_archivos_anon on storage.objects as restrictive for all to anon
    using (saas.archivo_de_clinica(name, (select saas.clinica_por_defecto()))) with check (saas.archivo_de_clinica(name, (select saas.clinica_por_defecto())));
  drop policy if exists saas_logos_admin on storage.objects;
  create policy saas_logos_admin on storage.objects for all to authenticated
    using      (bucket_id = 'logos_clinicas' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN')
    with check (bucket_id = 'logos_clinicas' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'CLINIC_ADMIN');
exception when insufficient_privilege or undefined_table or invalid_schema_name then
  raise warning 'REVISAR: no se pudieron crear las políticas de Storage (%). saas_verificar_aislamiento() lo mostrará como crítico.', sqlerrm;
end $$;

-- ---------- Registro de una clínica nueva ----------
-- Lo llama solo el servidor (service_role), después de crear la cuenta. Todo o nada.
create or replace function public.registrar_clinica(p_user_id uuid, p_email text, p_nombre text, p_clinica text, p_tax_id text default null, p_telefono text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_base text; v_slug text; n int := 1;
begin
  if not (select registro_abierto from saas.config) then raise exception 'REGISTRO_CERRADO'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('saas.registrar_clinica'));
  if (select count(*) from public.clinics where created_at > now() - interval '1 hour') >= 30 then raise exception 'DEMASIADOS_REGISTROS'; end if;
  if exists (select 1 from public.perfiles where id = p_user_id and clinic_id is not null) then raise exception 'La cuenta ya tiene una clínica'; end if;

  v_base := trim(both '-' from regexp_replace(translate(lower(trim(p_clinica)), 'áéíóúüñàèìòùçÁÉÍÓÚÜÑ', 'aeiouunaeioucaeiouun'), '[^a-z0-9]+', '-', 'g'));
  v_base := coalesce(nullif(trim(both '-' from left(v_base, 50)), ''), 'clinica');
  v_slug := v_base;
  while exists (select 1 from public.clinics where slug = v_slug) loop n := n + 1; v_slug := v_base || '-' || n; end loop;

  insert into public.clinics (name, slug, tax_id, email, phone, plan_id, subscription_status, trial_ends_at)
  values (trim(p_clinica), v_slug, nullif(trim(p_tax_id), ''), lower(trim(p_email)), nullif(trim(p_telefono), ''), 'pro', 'trialing', now() + interval '14 days')
  returning id into v_id;
  insert into public.sucursales (clinic_id, nombre) values (v_id, 'Casa matriz');
  -- El trigger de perfiles deja clinic_id y role en el token antes del primer ingreso
  insert into public.perfiles (id, nombre_completo, rol, username, clinic_id) values (p_user_id, trim(p_nombre), 'ADMIN', lower(trim(p_email)), v_id)
  on conflict (id) do update set nombre_completo = excluded.nombre_completo, rol = excluded.rol, username = excluded.username, clinic_id = excluded.clinic_id;
  return v_id;
end $$;
revoke all on function public.registrar_clinica(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.registrar_clinica(uuid, text, text, text, text, text) to service_role;

create or replace function public.saas_registro_abierto() returns boolean
language sql stable security definer set search_path = '' as $$ select registro_abierto from saas.config $$;
revoke all on function public.saas_registro_abierto() from public, anon, authenticated;
grant execute on function public.saas_registro_abierto() to service_role;

-- ---------- Revisión del aislamiento ----------
--   select * from public.saas_verificar_aislamiento();
-- 'critico' → no se pueden recibir más clínicas.   'revisar' → hay que leerlo con criterio (la base no puede decidirlo sola).
create or replace function public.saas_verificar_aislamiento() returns table (gravedad text, tipo text, objeto text, detalle text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare t regclass; v_nulas boolean;
begin
  for t in select * from saas.tablas_operativas() loop
    if not saas.tiene_columna(t, 'clinic_id') then
      return query select 'critico', 'tabla sin clinic_id', t::text, 'Ejecuta: select saas.agregar_clinic_id(''' || t::text || '''), saas.aislar_tabla(''' || t::text || ''');';
      continue;
    end if;
    if not (select relrowsecurity from pg_catalog.pg_class where oid = t) or not exists (
         select 1 from pg_catalog.pg_policy where polrelid = t and polname = 'saas_aislamiento' and not polpermissive) then
      return query select 'critico', 'tabla sin aislamiento', t::text, 'Ejecuta: select saas.aislar_tabla(''' || t::text || ''');';
    end if;
    execute format('select exists (select 1 from %s where clinic_id is null)', t) into v_nulas;
    if v_nulas then
      return query select case when t = 'public.perfiles'::regclass then 'revisar' else 'critico' end, 'filas sin clínica', t::text, 'Hay filas sin clinic_id: nadie las puede ver'::text;
    end if;
  end loop;

  return query select 'critico', 'vista que se salta RLS', c.oid::regclass::text, 'Falta security_invoker = true'::text from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and coalesce(array_to_string(c.reloptions, ','), '') !~ 'security_invoker=(true|on|1)'
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = c.oid and d.deptype = 'e');
  return query select 'critico', 'vista materializada abierta', c.oid::regclass::text, 'Las vistas materializadas no tienen RLS: quita el acceso a authenticated y anon'::text from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'm' and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select'));
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'saas_archivos_clinica') then
    return query select 'critico'::text, 'archivos sin aislamiento'::text, 'storage.objects'::text, 'Falta la política saas_archivos_clinica'::text;
  end if;

  return query select 'revisar', 'función que se salta RLS', p.oid::regprocedure::text,
      'SECURITY DEFINER: lee todas las clínicas. Debe filtrar por clinic_id o pasar a SECURITY INVOKER'::text
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype <> 'pg_catalog.trigger'::regtype
      and p.prosrc !~* 'clinic_id' and p.proname not like 'saas\_%' and p.proname <> 'registrar_clinica'
      and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'));
  return query select 'revisar', 'valor único entre clínicas', i.indexrelid::regclass::text,
      'Dos clínicas no pueden repetir el valor: ' || pg_catalog.pg_get_indexdef(i.indexrelid)
    from pg_catalog.pg_index i join saas.tablas_operativas() o(t) on i.indrelid = o.t
    where i.indisunique and not exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = i.indrelid and a.attnum = any (i.indkey::int2[])
                                          and (a.attname = 'clinic_id' or a.atttypid = 'pg_catalog.uuid'::regtype or a.attidentity <> '' or exists (select 1 from pg_catalog.pg_attrdef d where d.adrelid = a.attrelid and d.adnum = a.attnum
                                                                                                                                   and pg_catalog.pg_get_expr(d.adbin, d.adrelid) like 'nextval(%')));
  return query select 'revisar', 'tabla abierta a visitantes', pol.polrelid::regclass::text, 'No tenía RLS: se puede leer sin iniciar sesión (solo la clínica piloto)'::text
    from pg_catalog.pg_policy pol where pol.polname = 'saas_acceso_previo_anon';
end $$;
revoke all on function public.saas_verificar_aislamiento() from public, anon, authenticated;
grant execute on function public.saas_verificar_aislamiento() to service_role;

-- ---------- Abrir el registro público de clínicas ----------
-- Queda CERRADO hasta que alguien revise las funciones propias de la base que se saltan RLS (no están en el repositorio).
--   select public.saas_abrir_registro(true);      -- true = "ya revisé lo que aparece como 'revisar'"
--   update saas.config set registro_abierto = false;   -- volver a cerrar
create or replace function public.saas_abrir_registro(p_revisado boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare v_criticos text; v_pend int; r record;
begin
  select string_agg(tipo || ': ' || objeto, ' · ') into v_criticos from public.saas_verificar_aislamiento() where gravedad = 'critico';
  if v_criticos is not null then raise exception 'Hay problemas críticos: %', v_criticos; end if;

  -- Valores que eran únicos en toda la base y ahora lo son dentro de cada clínica (los índices nuevos los creó 04)
  for r in select * from (values ('categorias_prestaciones', 'nombre'), ('pagos_dentalink', 'numero')) as x(tabla, columna) loop
    continue when to_regclass('public.' || r.tabla) is null;
    perform saas.unico_por_clinica(('public.' || r.tabla)::regclass, r.columna);
  end loop;

  select count(*) into v_pend from public.saas_verificar_aislamiento() where gravedad = 'revisar' and tipo in ('función que se salta RLS', 'valor único entre clínicas');
  if v_pend > 0 and not coalesce(p_revisado, false) then
    raise exception 'Hay % puntos por revisar: select * from public.saas_verificar_aislamiento(); Cuando estén resueltos: select public.saas_abrir_registro(true);', v_pend;
  end if;
  update saas.config set registro_abierto = true;
  return 'Registro abierto';
end $$;
revoke all on function public.saas_abrir_registro(boolean) from public, anon, authenticated, service_role;

-- Cambia un único global (índice, restricción o llave primaria) de UNA columna por el equivalente dentro de la clínica
create or replace function saas.unico_por_clinica(p_tabla regclass, p_columna text) returns void
language plpgsql set search_path = '' as $$
declare r record; v_nuevo text := left((select relname from pg_catalog.pg_class where oid = p_tabla), 30) || '_clinica_' || p_columna || '_key'; v_pk boolean := false;
begin
  if not saas.tiene_columna(p_tabla, p_columna) then return; end if;
  execute format('create unique index if not exists %I on %s (clinic_id, %I)', v_nuevo, p_tabla, p_columna);
  for r in select i.indexrelid::regclass as indice, c.conname, c.contype from pg_catalog.pg_index i left join pg_catalog.pg_constraint c on c.conindid = i.indexrelid and c.conrelid = i.indrelid
            where i.indrelid = p_tabla and i.indisunique and i.indnkeyatts = 1
              and i.indkey[0] = (select attnum from pg_catalog.pg_attribute where attrelid = p_tabla and attname = p_columna) loop
    if r.conname is not null then execute format('alter table %s drop constraint %I', p_tabla, r.conname); v_pk := v_pk or r.contype = 'p';
    else execute format('drop index %s', r.indice); end if;
  end loop;
  if v_pk then execute format('alter table %s add primary key (clinic_id, %I)', p_tabla, p_columna); end if;
end $$;

revoke all on all functions in schema saas from public;
grant execute on function saas.puede_escribir(uuid), saas.clinica_por_defecto(), saas.archivo_de_clinica(text, uuid), saas.rol_saas(text) to anon, authenticated, service_role;

commit;

-- === ROLLBACK ===
-- Ejecutar después del rollback de 04. Devuelve vistas y RLS exactamente a como estaban (saas.cambios).
-- Los usuarios conectados deben cerrar y abrir sesión para soltar el token con clinic_id.
-- begin;
-- do $$
-- declare t regclass; r record;
-- begin
--   for t in select * from saas.tablas_operativas() loop
--     for r in select polname from pg_policy where polrelid = t and polname like 'saas\_%' loop execute format('drop policy %I on %s', r.polname, t); end loop;
--     execute format('drop trigger if exists saas_suscripcion on %s', t);
--     execute format('drop trigger if exists zz_saas_paciente_id on %s', t);
--     execute format('drop trigger if exists zz_saas_presupuesto_id on %s', t);
--   end loop;
--   for r in select objeto from saas.cambios where tipo = 'rls_encendido' loop execute format('alter table public.%I disable row level security', r.objeto); end loop;
--   for r in select objeto from saas.cambios where tipo = 'vista_invoker' loop execute format('alter view public.%I reset (security_invoker)', r.objeto); end loop;
--   delete from saas.cambios;
-- end $$;
-- drop policy if exists saas_archivos_clinica on storage.objects;
-- drop policy if exists saas_archivos_anon on storage.objects;
-- drop policy if exists saas_logos_admin on storage.objects;
-- drop trigger if exists zz_saas_claims on public.perfiles;
-- drop trigger if exists zz_saas_rol on public.perfiles;
-- drop trigger if exists zz_saas_limite on public.profesionales;
-- drop trigger if exists zz_saas_limite on public.sucursales;
-- drop trigger if exists saas_suscripcion on public.sucursales;
-- update auth.users set raw_app_meta_data = raw_app_meta_data - 'clinic_id' - 'role' where raw_app_meta_data ? 'clinic_id' or raw_app_meta_data ? 'role';
-- drop policy if exists planes_visibles on public.plans;
-- drop policy if exists mi_clinica on public.clinics;
-- drop policy if exists admin_edita_clinica on public.clinics;
-- drop policy if exists exige_dos_pasos on public.clinics;
-- drop policy if exists equipo_ve_sucursales on public.sucursales;
-- drop policy if exists admin_gestiona_sucursales on public.sucursales;
-- drop policy if exists exige_dos_pasos on public.sucursales;
-- revoke all on public.plans, public.clinics, public.sucursales from authenticated;
-- drop function if exists public.saas_abrir_registro(boolean);
-- drop function if exists public.saas_verificar_aislamiento();
-- drop function if exists public.saas_registro_abierto();
-- drop function if exists public.registrar_clinica(uuid, text, text, text, text, text);
-- drop function if exists saas.unico_por_clinica(regclass, text);
-- drop function if exists saas.archivo_de_clinica(text, uuid);
-- drop function if exists saas.aislar_tabla(regclass);
-- drop function if exists saas.limite_sucursales();
-- drop function if exists saas.limite_profesionales();
-- drop function if exists saas.exigir_suscripcion();
-- drop function if exists saas.validar_padre();
-- drop function if exists saas.proteger_rol();
-- drop function if exists saas.sincronizar_claims();
-- drop function if exists saas.rol_saas(text);
-- commit;
-- El bucket "logos_clinicas" se borra desde Storage en el panel de Supabase (si tiene archivos, hay que vaciarlo antes).
