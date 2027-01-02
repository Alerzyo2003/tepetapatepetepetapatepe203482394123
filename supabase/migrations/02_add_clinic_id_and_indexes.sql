-- =====================================================================================================
-- 02 · clinic_id en todas las tablas operativas + índices compuestos
-- -----------------------------------------------------------------------------------------------------
-- El esquema completo de producción no está en el repositorio, así que esta migración recorre las tablas
-- reales de "public" en vez de traer una lista fija: ninguna queda afuera por olvido.
--
-- clinic_id se crea SIN "not null" a propósito: las filas existentes todavía no tienen clínica.
-- 04_seed_pilot_clinic.sql las asigna y ahí mismo deja la columna como NOT NULL.
--
-- Agregar una columna vacía no reescribe la tabla ni dispara triggers. Los índices bloquean escrituras
-- mientras se crean (segundos en una base chica): ejecutar fuera del horario de atención.
-- Idempotente.
-- =====================================================================================================
begin;
set local lock_timeout = '15s';
set local statement_timeout = '30min';

-- ---------- Tablas que pertenecen a una clínica: todas las de public menos las del propio SaaS ----------
create or replace function saas.tablas_operativas() returns setof regclass
language sql stable set search_path = '' as $$
  select c.oid::regclass
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p') and not c.relispartition
     and c.relname not in ('clinics', 'plans', 'sucursales', 'billing_events')
     and not exists (select 1 from pg_catalog.pg_depend d where d.objid = c.oid and d.deptype = 'e')   -- de una extensión
   order by c.relname
$$;

create or replace function saas.tiene_columna(p_tabla regclass, p_columna text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_attribute
                  where attrelid = p_tabla and attname = p_columna and attnum > 0 and not attisdropped)
$$;

-- Crea el índice solo si la tabla y todas las columnas existen (siempre parte con clinic_id)
create or replace function saas.indice(p_tabla text, variadic p_columnas text[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_tabla  regclass := to_regclass(format('public.%I', p_tabla));
  v_cols   text[]   := array['clinic_id'] || p_columnas;
  v_nombre text;
  c        text;
begin
  if v_tabla is null then return; end if;
  foreach c in array v_cols loop
    if not saas.tiene_columna(v_tabla, c) then return; end if;
  end loop;
  v_nombre := left('saas_' || p_tabla || '_' || array_to_string(p_columnas, '_'), 54) || '_' || left(md5(p_tabla || array_to_string(p_columnas, ',')), 6);
  execute format('create index if not exists %I on %s (%s)', v_nombre, v_tabla,
                 (select string_agg(format('%I', x), ', ' order by n) from unnest(v_cols) with ordinality as u(x, n)));
end $$;

-- ---------- Clínica de cada fila nueva ----------
-- La base pone el clinic_id; el navegador no puede elegirlo ni cambiarlo.
--   · usuario conectado  → la clínica de su sesión (JWT)
--   · visitante (anon)   → la clínica piloto: es la única que hoy tiene portal web de agendamiento
--   · servidor / SQL     → la que venga indicada; si no viene, la del paciente, presupuesto, etc.; si no, la piloto
-- También protege las escrituras de funciones SECURITY DEFINER, que se saltan RLS.
create or replace function saas.asignar_clinica() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rol    text := coalesce(auth.role(), '');
  v_propia uuid;
  v_fila   jsonb;
  v_padre  record;
  v_tipo   text;
begin
  if v_rol = 'authenticated' then
    v_propia := nullif(auth.jwt() -> 'app_metadata' ->> 'clinic_id', '')::uuid;
    -- Sesión abierta desde antes de la migración: su token todavía no trae la clínica
    if v_propia is null then select p.clinic_id into v_propia from public.perfiles p where p.id = auth.uid(); end if;
  elsif v_rol = 'anon' then
    v_propia := saas.clinica_por_defecto();
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    if v_rol in ('authenticated', 'anon') and old.clinic_id is not null then
      if old.clinic_id is distinct from v_propia then
        raise exception 'El registro pertenece a otra clínica' using errcode = '42501';
      end if;
      if tg_op = 'UPDATE' and new.clinic_id is distinct from old.clinic_id then
        raise exception 'No se puede cambiar la clínica de un registro' using errcode = '42501';
      end if;
    end if;
    if tg_op = 'DELETE' then return old; end if;
    new.clinic_id := coalesce(new.clinic_id, old.clinic_id);
    return new;
  end if;

  if v_rol in ('authenticated', 'anon') then
    if v_propia is null then
      if saas.clinica_por_defecto() is null then return new; end if;          -- entre 02 y 04: aún no hay clínicas
      raise exception 'Tu cuenta no está asociada a una clínica' using errcode = '42501';
    end if;
    if new.clinic_id is not null and new.clinic_id <> v_propia then
      raise exception 'No se puede crear un registro en otra clínica' using errcode = '42501';
    end if;
    new.clinic_id := v_propia;
    return new;
  end if;

  if new.clinic_id is not null then return new; end if;
  v_fila := to_jsonb(new);

  -- Una cuenta sin clínica conocida NUNCA cae en la piloto: queda sin clínica y por lo tanto sin acceso a datos
  if tg_table_name = 'perfiles' then
    select nullif(u.raw_app_meta_data ->> 'clinic_id', '')::uuid into new.clinic_id from auth.users u where u.id = (v_fila ->> 'id')::uuid;
    return new;
  end if;

  for v_padre in select * from (values ('paciente_id', 'pacientes'), ('presupuesto_id', 'presupuestos'), ('cita_id', 'citas'),
                                       ('conversacion_id', 'conversaciones'), ('plantilla_id', 'plantillas'), ('usuario_id', 'perfiles'), ('creado_por', 'perfiles')) as x(columna, tabla)
  loop
    continue when v_fila ->> v_padre.columna is null or to_regclass('public.' || v_padre.tabla) is null;
    select format_type(a.atttypid, null) into v_tipo from pg_catalog.pg_attribute a
     where a.attrelid = ('public.' || v_padre.tabla)::regclass and a.attname = 'id';
    begin
      execute format('select clinic_id from public.%I where id = ($1)::%s', v_padre.tabla, v_tipo) into new.clinic_id using v_fila ->> v_padre.columna;
    exception when invalid_text_representation then null;                      -- la columna guarda otra cosa (no un id)
    end;
    exit when new.clinic_id is not null;
  end loop;

  new.clinic_id := coalesce(new.clinic_id, saas.clinica_por_defecto());
  return new;
end $$;
revoke all on function saas.asignar_clinica(), saas.tablas_operativas(), saas.tiene_columna(regclass, text), saas.indice(text, text[]) from public;

-- Deja una tabla lista para multi-clínica. Sirve también para tablas futuras:
--   select saas.agregar_clinic_id('public.mi_tabla'); select saas.aislar_tabla('public.mi_tabla');
create or replace function saas.agregar_clinic_id(p_tabla regclass) returns void
language plpgsql set search_path = '' as $$
declare
  v_nombre text := (select relname from pg_catalog.pg_class where oid = p_tabla);
  v_fecha  text;
begin
  if not saas.tiene_columna(p_tabla, 'clinic_id') then
    execute format('alter table %s add column clinic_id uuid', p_tabla);
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = p_tabla and contype = 'f' and confrelid = 'public.clinics'::regclass) then
    execute format('alter table %s add constraint %I foreign key (clinic_id) references public.clinics(id) on delete cascade', p_tabla, left(v_nombre, 46) || '_clinic_id_fkey');
  end if;

  -- "aa_": corre antes que los demás triggers, que ya ven la fila con su clínica
  execute format('drop trigger if exists aa_saas_clinica on %s', p_tabla);
  execute format('create trigger aa_saas_clinica before insert or update or delete on %s for each row execute function saas.asignar_clinica()', p_tabla);

  -- Un índice por tabla: clínica + su fecha principal (también sirve para la llave foránea)
  select x into v_fecha from unnest(array['created_at','creado_en','fecha_pago','fecha_subida','fecha_creacion','fecha_apertura','fecha_emision',
                                          'fecha_examen','solicitado_en','ocurrido_en','abierto_en','inicio','fecha']) with ordinality as t(x, n)
   where saas.tiene_columna(p_tabla, x) order by n limit 1;
  if v_fecha is not null then perform saas.indice(v_nombre, v_fecha); else perform saas.indice(v_nombre, variadic array[]::text[]); end if;
end $$;
revoke all on function saas.agregar_clinic_id(regclass) from public;

do $$
declare t regclass; n int := 0;
begin
  for t in select * from saas.tablas_operativas() loop
    perform saas.agregar_clinic_id(t);
    n := n + 1;
  end loop;
  raise notice 'clinic_id listo en % tablas', n;
end $$;

-- ---------- Índices para las consultas que más se repiten en la app ----------
select saas.indice('citas', 'inicio');
select saas.indice('citas', 'estado', 'inicio');
select saas.indice('citas', 'profesional_id', 'inicio');
select saas.indice('citas', 'paciente_id', 'inicio');
select saas.indice('pacientes', 'activo', 'nombre');
select saas.indice('pacientes', 'apellido');
select saas.indice('pacientes', 'rut');
select saas.indice('pagos', 'fecha_pago');
select saas.indice('pagos', 'paciente_id', 'fecha_pago');
select saas.indice('pagos', 'estado', 'fecha_pago');
select saas.indice('presupuestos', 'paciente_id', 'created_at');
select saas.indice('presupuestos', 'estado', 'created_at');
select saas.indice('presupuesto_items', 'presupuesto_id');
select saas.indice('presupuesto_items', 'profesional_id', 'estado');
select saas.indice('evoluciones', 'paciente_id');
select saas.indice('bloqueos_agenda', 'profesional_id', 'fecha');
select saas.indice('disponibilidad_profesional', 'profesional_id', 'dia_semana');
select saas.indice('box_asignaciones', 'fecha');
select saas.indice('documentos_pacientes', 'paciente_id', 'fecha_subida');
select saas.indice('sesiones_caja', 'estado', 'fecha_apertura');
select saas.indice('egresos', 'fecha');
select saas.indice('liquidaciones', 'profesional_id', 'fecha_pago');
select saas.indice('correos_enviados', 'estado', 'creado_en');
select saas.indice('correos_enviados', 'tipo', 'creado_en');
select saas.indice('seguimiento_contactos', 'lista', 'created_at');
select saas.indice('lista_espera', 'estado', 'created_at');
select saas.indice('solicitudes', 'estado', 'created_at');
select saas.indice('auditoria_clinica', 'fecha');
select saas.indice('mensajes', 'conversacion_id', 'created_at');
select saas.indice('prestaciones', 'Nombre Categoria');
select saas.indice('profesionales', 'activo');
select saas.indice('perfiles', 'rol');

commit;

-- === ROLLBACK ===
-- Ejecutar después del rollback de 04 y 03. Al quitar la columna se van también sus índices y llaves foráneas.
-- No borra ninguna fila.
-- begin;
-- do $$
-- declare t regclass;
-- begin
--   for t in select * from saas.tablas_operativas() loop
--     execute format('drop trigger if exists aa_saas_clinica on %s', t);
--     execute format('alter table %s drop column if exists clinic_id', t);
--   end loop;
-- end $$;
-- drop function if exists saas.agregar_clinic_id(regclass);
-- drop function if exists saas.asignar_clinica();
-- drop function if exists saas.indice(text, text[]);
-- drop function if exists saas.tiene_columna(regclass, text);
-- drop function if exists saas.tablas_operativas();
-- commit;
