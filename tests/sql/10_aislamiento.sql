-- Comprueba el comportamiento después de las 4 migraciones. Cualquier falla detiene el script.
\set ON_ERROR_STOP on
set role dueno;
create schema prueba; grant usage on schema prueba to anon, authenticated, service_role;
create function prueba.ok(cond boolean, que text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FALLA: %', que; end if; raise notice 'ok  %', que; end $$;
create function prueba.falla(q text, patron text, que text) returns void language plpgsql as $$
begin execute q; raise exception 'FALLA: % (no dio error)', que;
exception when others then if sqlerrm like 'FALLA:%' or sqlerrm !~ patron then raise exception 'FALLA: % → %', que, sqlerrm; end if; raise notice 'ok  %', que; end $$;
-- Token que entregaría Supabase: lo que hoy diga auth.users
create function prueba.entrar(u uuid) returns void language sql security definer as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated', 'app_metadata', (select raw_app_meta_data from auth.users where id = u))::text, false) $$;
create function prueba.como(r text) returns void language sql as $$ select set_config('request.jwt.claims', jsonb_build_object('role', r)::text, false) $$;
\set pilotoAdmin '''a0000000-0000-4000-8000-000000000001'''
\set pilotoDoc '''a0000000-0000-4000-8000-000000000002'''
\set nuevoAdmin '''c0000000-0000-4000-8000-000000000001'''
\set pacPiloto '''b0000000-0000-4000-8000-000000000001'''

-- ── Datos existentes intactos ──
select prueba.ok((select count(*) from public.pacientes) = 201 and not exists (select 1 from public.pacientes where clinic_id is null), 'todos los pacientes siguen y tienen clínica');
select prueba.ok(exists (select 1 from public.pacientes where id = :pacPiloto), 'los ids originales no cambian');
select prueba.ok((select count(*) from public.historial_fichas) = 0, 'el traspaso no ensucia el historial de fichas');
select prueba.ok(not exists (select 1 from public.citas where modificado_en is not null), 'el traspaso no toca la fecha de modificación');
select prueba.ok((select tgenabled from pg_trigger where tgname = 'apagado') = 'D' and (select tgenabled from pg_trigger where tgname = 'modificado') = 'O', 'los triggers quedan como estaban');
select prueba.ok((select raw_app_meta_data ->> 'role' from auth.users where id = :pilotoAdmin) = 'CLINIC_ADMIN' and (select raw_app_meta_data ->> 'provider' from auth.users where id = :pilotoAdmin) = 'email', 'claims puestos sin perder los anteriores');
select prueba.ok((select attnotnull from pg_attribute where attrelid = 'public.citas'::regclass and attname = 'clinic_id'), 'clinic_id es NOT NULL');
select prueba.ok(not exists (select 1 from public.saas_verificar_aislamiento() where gravedad = 'critico'), 'sin problemas críticos de aislamiento');
select prueba.ok(exists (select 1 from public.saas_verificar_aislamiento() where objeto like 'total_pagos%' or objeto like 'public.total_pagos%'), 'detecta la función que se salta RLS');

-- ── Registro de la segunda clínica ──
insert into auth.users (id, email, raw_app_meta_data) values (:nuevoAdmin, 'ana@nueva.cl', '{}');
select prueba.falla('select public.registrar_clinica(''c0000000-0000-4000-8000-000000000001'', ''ana@nueva.cl'', ''Ana'', ''Clínica Ñandú & Cía'', ''76.111.222-3'')', 'REGISTRO_CERRADO', 'el registro parte cerrado');
select prueba.falla('select public.saas_abrir_registro()', 'por revisar', 'no abre sin revisar las funciones');
select public.saas_abrir_registro(true);
set role service_role; select prueba.como('service_role');
select public.registrar_clinica(:nuevoAdmin, 'ana@nueva.cl', 'Ana', 'Clínica Ñandú & Cía', '76.111.222-3') as nueva \gset
select prueba.ok((select slug = 'clinica-nandu-cia' and plan_id = 'pro' and subscription_status = 'trialing' and trial_ends_at between now() + interval '13 days 23 hours' and now() + interval '14 days' from public.clinics where id = :'nueva'), 'clínica nueva: 14 días de prueba del plan pro');
select prueba.falla('select public.registrar_clinica(gen_random_uuid(), ''x@x.cl'', ''X'', ''Otra'', ''761112223'')', 'clinics_tax_id_unico', 'el mismo RUT no abre otra prueba');
set role dueno; select set_config('request.jwt.claims', '', false);

-- ── La clínica nueva no ve nada de la piloto ──
set role authenticated; select prueba.entrar(:nuevoAdmin);
select prueba.ok((select count(*) from public.pacientes) + (select count(*) from public.citas) + (select count(*) from public.pagos) + (select count(*) from public.temp_items) + (select count(*) from public.v_deuda) = 0, 'no ve pacientes, citas, pagos, tablas internas ni vistas ajenas');
select prueba.ok((select count(*) from public.perfiles) = 1 and (select count(*) from public.clinics) = 1, 'solo ve su equipo y su clínica');
select prueba.ok((select count(*) from storage.objects) = 0, 'no ve archivos ajenos');
select prueba.falla('insert into storage.objects (bucket_id, name) values (''pacientes_docs'', ''b0000000-0000-4000-8000-000000000001/x.webp'')', 'row-level security', 'no sube archivos a una ficha ajena');
select prueba.falla('select stripe_customer_id from public.clinics', 'permission denied', 'los datos de la pasarela no salen al navegador');
insert into public.pacientes (id, nombre) values ('d0000000-0000-4000-8000-000000000001', 'De Ana');
select prueba.ok((select clinic_id = :'nueva' from public.pacientes), 'la base pone la clínica sola');
select prueba.falla(format('insert into public.pacientes (nombre, clinic_id) values (''x'', (select clinica from (select %L::uuid clinica) z))', gen_random_uuid()), 'otra clínica', 'no crea en otra clínica');
select prueba.falla('insert into public.citas (paciente_id) values (''b0000000-0000-4000-8000-000000000001'')', 'otra clínica', 'no agenda a un paciente ajeno');
select prueba.falla('select public.registrar_pago(''b0000000-0000-4000-8000-000000000001'', 10)', 'otra clínica', 'ni por una función SECURITY DEFINER');
update public.pacientes set nombre = 'hackeado'; delete from public.evoluciones;
select prueba.falla('update public.pacientes set clinic_id = gen_random_uuid()', 'otra clínica|cambiar la clínica|row-level', 'no mueve registros de clínica');
select prueba.falla('update public.clinics set subscription_status = ''lifetime''', 'permission denied', 'no se regala la suscripción');
update public.clinics set name = 'Clínica de Ana';
insert into public.categorias_prestaciones (nombre) values ('ENDODONCIA');
select prueba.ok(true, 'puede usar el mismo nombre de categoría que otra clínica');
insert into storage.objects (bucket_id, name) values ('logos_clinicas', :'nueva' || '/logo.webp'), ('pacientes_docs', 'd0000000-0000-4000-8000-000000000001/rx.webp');
reset role; set role dueno;
select prueba.ok((select count(*) from public.pacientes where nombre = 'hackeado') = 1 and (select count(*) from public.evoluciones) = 201 and (select name from public.clinics where slug = 'clinica-dignidad') = 'Clínica Dignidad', 'los datos de la piloto siguen iguales');

-- ── La piloto sigue trabajando igual ──
set role authenticated; select prueba.entrar(:pilotoAdmin);
select prueba.ok((select count(*) from public.pacientes) = 201 and (select count(*) from public.v_deuda) = 201 and (select count(*) from storage.objects) = 2, 'la piloto ve todo lo suyo y nada más');
update public.evoluciones set texto = 'editada' where paciente_id = :pacPiloto;
select public.registrar_pago(:pacPiloto, 99);
select prueba.ok((select count(*) from public.historial_fichas) = 1, 'el historial de fichas sigue funcionando');
-- Sesión abierta desde antes de la migración (token sin claims)
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', false);
select prueba.ok((select count(*) from public.pacientes) = 0, 'un token antiguo no ve datos hasta renovarse');
select prueba.entrar(:pilotoDoc);
select prueba.falla('insert into public.bancos (nombre) values (''X'')', 'row-level security', 'un profesional no cambia la configuración');
select prueba.falla('update public.perfiles set rol = ''ADMIN'' where id = ''a0000000-0000-4000-8000-000000000002''', 'Solo administración', 'nadie se sube de rol');
update public.clinics set name = 'x';
reset role; set role dueno; select set_config('request.jwt.claims', '', false);
select prueba.ok(not exists (select 1 from public.clinics where name = 'x'), 'un profesional no edita la clínica');

-- ── Portal web (anon) y servidor sin clinic_id ──
set role anon; select prueba.como('anon');
select prueba.ok((select count(*) from public.profesionales) = 15, 'el portal ve solo profesionales de la piloto');
insert into public.citas (paciente_id, inicio, estado) values (:pacPiloto, now(), 'web');
set role service_role; select prueba.como('service_role');
insert into public.citas (paciente_id, estado) values ('d0000000-0000-4000-8000-000000000001', 'srv');
select prueba.ok((select clinic_id from public.citas where estado = 'srv') = :'nueva', 'el servidor hereda la clínica del paciente');
select prueba.ok((select clinic_id from public.citas where estado = 'web') = (select id from public.clinics where slug = 'clinica-dignidad'), 'la hora web queda en la piloto');

-- ── Una cuenta creada por el registro público de Auth no cae en la piloto ──
set role dueno; select set_config('request.jwt.claims', '', false);
insert into auth.users (id) values ('e0000000-0000-4000-8000-000000000001');
insert into public.perfiles (id, rol) values ('e0000000-0000-4000-8000-000000000001', 'ADMIN');
set role authenticated; select prueba.entrar('e0000000-0000-4000-8000-000000000001');
select prueba.ok((select count(*) from public.pacientes) = 0, 'cuenta sin clínica: sin datos');
select prueba.falla('insert into public.pacientes (nombre) values (''x'')', 'no está asociada', 'cuenta sin clínica: sin escritura');

-- ── Límites del plan ──
set role service_role; select prueba.como('service_role');
update public.clinics set plan_id = 'basic' where id = :'nueva';
insert into public.profesionales (user_id, nombre, clinic_id) values (gen_random_uuid(), 'uno', :'nueva'), (gen_random_uuid(), 'dos', :'nueva');
select prueba.falla(format('insert into public.profesionales (user_id, nombre, clinic_id) values (gen_random_uuid(), ''tres'', %L)', :'nueva'), 'LIMITE_PLAN:profesionales:2', 'plan básico: no entra un 3er profesional');
insert into public.profesionales (user_id, nombre, clinic_id, activo) values (gen_random_uuid(), 'inactivo', :'nueva', false);
select prueba.falla('update public.profesionales set activo = true where nombre = ''inactivo''', 'LIMITE_PLAN', 'ni reactivando uno');
select prueba.falla(format('insert into public.sucursales (clinic_id, nombre) values (%L, ''Segunda'')', :'nueva'), 'LIMITE_PLAN:sucursales:1', 'plan básico: una sucursal');
update public.clinics set plan_id = 'pro' where id = :'nueva';
insert into public.sucursales (clinic_id, nombre) values (:'nueva', 'Segunda'), (:'nueva', 'Tercera');
select prueba.falla(format('insert into public.sucursales (clinic_id, nombre) values (%L, ''Cuarta'')', :'nueva'), 'LIMITE_PLAN:sucursales:3', 'plan pro: tres sucursales');

-- ── Bloqueo suave ──
update public.clinics set trial_ends_at = now() - interval '1 minute' where id = :'nueva';
set role authenticated; select prueba.entrar(:nuevoAdmin);
select prueba.ok((select count(*) from public.pacientes) = 1, 'prueba vencida: sigue viendo sus fichas');
select prueba.falla('insert into public.pacientes (nombre) values (''x'')', 'SUSCRIPCION_VENCIDA', 'prueba vencida: no crea pacientes');
select prueba.falla('update public.citas set estado = ''x''', 'SUSCRIPCION_VENCIDA', 'prueba vencida: no edita citas');
select prueba.falla('select public.registrar_pago(''d0000000-0000-4000-8000-000000000001'', 1)', 'SUSCRIPCION_VENCIDA', 'prueba vencida: tampoco por función');
insert into public.auditoria_clinica (accion) values ('VER');
select prueba.ok(true, 'prueba vencida: la auditoría se sigue registrando');
set role service_role; select prueba.como('service_role');
update public.clinics set subscription_status = 'past_due', past_due_since = now() - interval '2 days' where id = :'nueva';
select prueba.ok(saas.puede_escribir(:'nueva'), 'pago rechazado: 3 días de gracia');
update public.clinics set past_due_since = now() - interval '4 days' where id = :'nueva';
select prueba.ok(not saas.puede_escribir(:'nueva'), 'pago rechazado: se bloquea después de la gracia');

-- ── Borrar una clínica no puede ser un accidente ──
set role dueno; select set_config('request.jwt.claims', '', false);
select prueba.falla('delete from public.clinics where slug = ''clinica-nandu-cia''', 'elimina todas sus fichas', 'no se borra una clínica sin querer');

-- ── Repetir 04 con más clínicas no regala acceso ni cambia datos ──
set client_min_messages = warning;
\i supabase/migrations/04_seed_pilot_clinic.sql
set client_min_messages = notice;
select prueba.ok((select clinic_id is null from public.perfiles where id = 'e0000000-0000-4000-8000-000000000001'), 'repetir 04 no mete cuentas ajenas en la piloto');
select prueba.ok((select count(*) from public.pacientes where clinic_id = :'nueva') = 1, 'repetir 04 no mueve fichas de otra clínica');

-- ── RLS usa el índice y calcula el claim una sola vez ──
set role authenticated; select prueba.entrar(:pilotoAdmin); set enable_seqscan = off;
explain (costs off) select * from public.citas where inicio > now() order by inicio;
reset role;
