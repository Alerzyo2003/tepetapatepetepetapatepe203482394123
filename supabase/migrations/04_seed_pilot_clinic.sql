-- =====================================================================================================
-- 04 · Clínica piloto: todos los datos actuales pasan a ser de la primera clínica
-- -----------------------------------------------------------------------------------------------------
-- · Crea la clínica piloto con plan "enterprise" y suscripción "lifetime" (nunca vence ni se cobra).
-- · Pone su clinic_id en todas las filas que no tienen clínica. NO cambia ningún id ni otro dato.
-- · Deja clinic_id como NOT NULL.
-- Todo ocurre en una transacción: si algo falla, no queda nada a medias. Idempotente.
--
-- ANTES DE EJECUTAR: revisa los datos de la clínica (abajo) y completa el RUT si quieres.
-- Las filas se actualizan con los triggers de usuario apagados solo durante esta transacción: así no se llena el
-- historial de fichas con cambios que no son clínicos ni se tocan las fechas de "última modificación".
-- =====================================================================================================
begin;
set local lock_timeout = '30s';
set local statement_timeout = '60min';
set constraints all immediate;

do $$
declare
  v_slug    constant text := 'clinica-dignidad';
  v_clinica uuid;
  t         regclass;
  g         record;
  v_n       bigint;
  v_total   bigint := 0;
  v_primera boolean := (select clinica_por_defecto is null from saas.config);
begin
  insert into public.clinics (name, slug, tax_id, email, phone, address, plan_id, subscription_status, trial_ends_at, onboarding_completed, settings)
  values (
    'Clínica Dignidad', v_slug,
    null,                                               -- RUT de la empresa, ej: '76.123.456-7'
    null,                                               -- correo de contacto
    '+56 9 6646 7641', 'Av. Venancia Leiva 1871, La Pintana',
    'enterprise', 'lifetime', null, true,
    jsonb_build_object('marca', jsonb_build_object(
      'razon_social', 'Centro Médico y Dental Dignidad SpA',
      'lema', 'Que sonreír sea costumbre',
      'comuna', 'La Pintana',
      'telefono_2', '+56 9 9446 4662',
      'logo_url', '/logo.png',
      'simbolo_url', '/marca/simbolo.png',
      'portal_url', 'https://agendar.clinicadignidad.cl',
      'resena_url', 'https://g.page/r/CTmbdo9C4oVGEBM/review',
      'mapa_url', 'https://www.google.com/maps/search/?api=1&query=Av.+Venancia+Leiva+1871,+La+Pintana')))
  on conflict (slug) do nothing;
  select id into strict v_clinica from public.clinics where slug = v_slug;

  update saas.config set clinica_por_defecto = v_clinica where clinica_por_defecto is null;
  insert into public.sucursales (clinic_id, nombre, direccion, telefono)
  select v_clinica, 'Casa matriz', 'Av. Venancia Leiva 1871, La Pintana', '+56 9 6646 7641'
   where not exists (select 1 from public.sucursales where clinic_id = v_clinica);

  for t in select * from saas.tablas_operativas() loop
    -- Al repetir el archivo más adelante, una cuenta sin clínica NO pasa a la piloto: tendría acceso a sus fichas
    continue when t = 'public.perfiles'::regclass and not v_primera;
    -- Solo se apagan los triggers que están encendidos, y se vuelven a dejar igual
    create temp table if not exists saas_triggers (nombre text) on commit drop;
    truncate saas_triggers;
    insert into saas_triggers select tgname from pg_trigger where tgrelid = t and not tgisinternal and tgenabled = 'O';
    for g in select nombre from saas_triggers loop execute format('alter table %s disable trigger %I', t, g.nombre); end loop;

    execute format('update %s set clinic_id = $1 where clinic_id is null', t) using v_clinica;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
    if v_n > 0 then raise notice '%: % filas', t, v_n; end if;

    for g in select nombre from saas_triggers loop execute format('alter table %s enable trigger %I', t, g.nombre); end loop;

    -- "perfiles" es la excepción: una cuenta sin clínica es una cuenta SIN acceso a datos. Si fuera obligatoria,
    -- fallaría la creación de usuarios desde el panel de Supabase.
    if t <> 'public.perfiles'::regclass then execute format('alter table %s alter column clinic_id set not null', t); end if;
  end loop;
  raise notice 'Total: % filas asignadas a la clínica piloto', v_total;
end $$;

-- clinic_id y role en el token de cada usuario. Lo toman al renovar la sesión; la app nueva lo pide sola al abrir.
update auth.users u
   set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('clinic_id', p.clinic_id, 'role', saas.rol_saas(p.rol))
  from public.perfiles p
 where p.id = u.id and p.clinic_id is not null;

-- Únicos por clínica. Conviven con los globales actuales (la app publicada hoy los usa); saas_abrir_registro() quita los globales.
do $$ begin
  if to_regclass('public.categorias_prestaciones') is not null and saas.tiene_columna('public.categorias_prestaciones', 'nombre') then
    create unique index if not exists categorias_prestaciones_clinica_nombre_key on public.categorias_prestaciones (clinic_id, nombre);
  end if;
  if to_regclass('public.pagos_dentalink') is not null then
    create unique index if not exists pagos_dentalink_clinica_numero_key on public.pagos_dentalink (clinic_id, numero);
  end if;
end $$;

commit;

-- ---------- Revisión (solo lectura) ----------
-- select id, name, plan_id, subscription_status from public.clinics;
-- select * from public.saas_verificar_aislamiento();          -- no debe salir ningún 'critico'

-- === ROLLBACK ===
-- Ejecutar antes que los otros rollback (orden: 04, 03, 02, 01). No borra ningún dato clínico: solo deja clinic_id en blanco.
-- No se puede usar si ya hay otras clínicas registradas (mezclaría sus datos): el primer bloque lo impide.
-- begin;
-- do $$
-- declare t regclass; g record;
-- begin
--   if (select count(*) from public.clinics) > 1 then raise exception 'Hay más de una clínica: no se puede volver a una sola sin mezclar datos'; end if;
--   if to_regclass('public.pagos_dentalink') is not null and exists (select 1 from pg_constraint where conrelid = 'public.pagos_dentalink'::regclass and contype = 'p' and array_length(conkey, 1) = 2) then
--     alter table public.pagos_dentalink drop constraint pagos_dentalink_pkey;
--     alter table public.pagos_dentalink add primary key (numero);
--   end if;
--   for t in select * from saas.tablas_operativas() loop
--     execute format('alter table %s alter column clinic_id drop not null', t);
--     create temp table if not exists saas_triggers (nombre text) on commit drop;
--     truncate saas_triggers;
--     insert into saas_triggers select tgname from pg_trigger where tgrelid = t and not tgisinternal and tgenabled = 'O';
--     for g in select nombre from saas_triggers loop execute format('alter table %s disable trigger %I', t, g.nombre); end loop;
--     execute format('update %s set clinic_id = null where clinic_id is not null', t);
--     for g in select nombre from saas_triggers loop execute format('alter table %s enable trigger %I', t, g.nombre); end loop;
--   end loop;
-- end $$;
-- drop index if exists public.pagos_dentalink_clinica_numero_key;
-- -- categorias_prestaciones: si ya abriste el registro, su único global se quitó; se vuelve a crear
-- create unique index if not exists categorias_prestaciones_nombre_key on public.categorias_prestaciones (nombre);
-- drop index if exists public.categorias_prestaciones_clinica_nombre_key;
-- update saas.config set clinica_por_defecto = null, registro_abierto = false;
-- set local saas.permitir_borrar_clinica = 'si';
-- delete from public.clinics where slug = 'clinica-dignidad';
-- commit;
