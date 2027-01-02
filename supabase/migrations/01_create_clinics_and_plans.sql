-- =====================================================================================================
-- 01 · Clínicas, planes, sucursales y facturación
-- -----------------------------------------------------------------------------------------------------
-- Solo CREA objetos nuevos: no toca ninguna tabla existente.
-- Se puede ejecutar más de una vez (idempotente).
--
-- Los ayudantes internos viven en el esquema "saas", que NO se publica en la API de Supabase.
-- =====================================================================================================
begin;
set local lock_timeout = '10s';

create schema if not exists saas;
revoke all on schema saas from public;
grant usage on schema saas to anon, authenticated, service_role;

-- ---------- Planes (los mismos límites que config/plans.ts; si cambias uno, cambia el otro) ----------
create table if not exists public.plans (
  id                text primary key,
  nombre            text    not null,
  max_profesionales integer,                              -- null = ilimitados
  max_sucursales    integer,                              -- null = ilimitadas
  funciones         jsonb   not null default '{}'::jsonb
);
comment on table public.plans is 'Límites y funciones de cada plan. null = ilimitado. Espejo de config/plans.ts';

insert into public.plans (id, nombre, max_profesionales, max_sucursales, funciones) values
  ('trial',      'Prueba gratis', 10,   3,    '{"recordatorios": true,  "reportes_avanzados": true,  "exportacion_masiva": false, "soporte_prioritario": false}'),
  ('basic',      'Básico',        2,    1,    '{"recordatorios": false, "reportes_avanzados": false, "exportacion_masiva": false, "soporte_prioritario": false}'),
  ('pro',        'Profesional',   10,   3,    '{"recordatorios": true,  "reportes_avanzados": true,  "exportacion_masiva": false, "soporte_prioritario": false}'),
  ('enterprise', 'Clínica',       null, null, '{"recordatorios": true,  "reportes_avanzados": true,  "exportacion_masiva": true,  "soporte_prioritario": true}')
on conflict (id) do update
  set nombre = excluded.nombre, max_profesionales = excluded.max_profesionales,
      max_sucursales = excluded.max_sucursales, funciones = excluded.funciones;

-- ---------- Clínicas ----------
create table if not exists public.clinics (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null check (length(trim(name)) between 2 and 120),
  slug                   text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  tax_id                 text,                                                 -- RUT / ID fiscal
  email                  text,
  phone                  text,
  address                text,
  plan_id                text not null default 'pro' references public.plans(id)
                           check (plan_id in ('trial', 'basic', 'pro', 'enterprise')),
  subscription_status    text not null default 'trialing'
                           check (subscription_status in ('trialing', 'active', 'past_due', 'canceled', 'lifetime')),
  trial_ends_at          timestamptz default (now() + interval '14 days'),
  current_period_end     timestamptz,
  past_due_since         timestamptz,                                          -- desde cuándo falla el cobro (3 días de gracia)
  cancel_at_period_end   boolean not null default false,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  onboarding_completed   boolean not null default false,
  settings               jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at             timestamptz not null default now()
);
comment on table public.clinics is 'Una fila por clínica (tenant). Todas las tablas operativas apuntan aquí con clinic_id';

-- Un mismo RUT no puede abrir varias pruebas gratis
create unique index if not exists clinics_tax_id_unico
  on public.clinics ((regexp_replace(upper(tax_id), '[^0-9A-Z]', '', 'g')))
  where nullif(regexp_replace(upper(tax_id), '[^0-9A-Z]', '', 'g'), '') is not null;

-- ---------- Sucursales ----------
create table if not exists public.sucursales (
  id         uuid primary key default gen_random_uuid(),
  clinic_id  uuid not null references public.clinics(id) on delete cascade,
  nombre     text not null check (length(trim(nombre)) between 2 and 120),
  direccion  text,
  telefono   text,
  activa     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists sucursales_clinic_idx on public.sucursales (clinic_id, created_at);

-- ---------- Avisos de la pasarela ya procesados (un mismo aviso puede llegar varias veces) ----------
create table if not exists public.billing_events (
  id         text primary key,                                                 -- id del evento en la pasarela
  provider   text not null,
  type       text not null,
  clinic_id  uuid references public.clinics(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists billing_events_clinic_idx on public.billing_events (clinic_id, created_at desc);

-- ---------- Ajustes internos (una sola fila) ----------
create table if not exists saas.config (
  unica                boolean primary key default true check (unica),
  clinica_por_defecto  uuid references public.clinics(id) on delete restrict,  -- la clínica piloto
  registro_abierto     boolean not null default false                         -- candado: ver saas_abrir_registro() en 03
);
insert into saas.config (unica) values (true) on conflict do nothing;

-- Lo que las migraciones cambiaron en objetos que ya existían: permite un rollback exacto
create table if not exists saas.cambios (
  tipo   text not null,
  objeto text not null,
  primary key (tipo, objeto)
);

-- ---------- ¿La clínica puede crear y editar? (misma regla que lib/saas/suscripcion.ts) ----------
create or replace function saas.puede_escribir(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case c.subscription_status
             when 'lifetime' then true
             when 'active'   then true
             when 'trialing' then c.trial_ends_at > now()
             when 'past_due' then coalesce(c.past_due_since, now()) + interval '3 days' > now()
             else false
           end
      from public.clinics c where c.id = p_clinic), false)
$$;

create or replace function saas.clinica_por_defecto() returns uuid
language sql stable security definer set search_path = '' as $$
  select clinica_por_defecto from saas.config
$$;

-- Una clínica no se borra por accidente: su borrado arrastra (CASCADE) todas las fichas clínicas.
-- Para hacerlo a propósito:  begin; set local saas.permitir_borrar_clinica = 'si'; delete from public.clinics where id = '…'; commit;
create or replace function saas.proteger_clinica() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('saas.permitir_borrar_clinica', true), '') <> 'si' then
    raise exception 'Borrar una clínica elimina todas sus fichas. Si es a propósito, activa saas.permitir_borrar_clinica en la misma transacción.';
  end if;
  return old;
end $$;
drop trigger if exists proteger_clinica on public.clinics;
create trigger proteger_clinica before delete on public.clinics for each row execute function saas.proteger_clinica();

-- ---------- Cerradas desde el primer momento: las políticas de acceso llegan en 03 ----------
alter table public.plans          enable row level security;
alter table public.clinics        enable row level security;
alter table public.sucursales     enable row level security;
alter table public.billing_events enable row level security;
revoke all on public.plans, public.clinics, public.sucursales, public.billing_events from anon, authenticated;
grant all on public.plans, public.clinics, public.sucursales, public.billing_events to service_role;
revoke all on all tables in schema saas from public, anon, authenticated;
revoke all on function saas.puede_escribir(uuid), saas.clinica_por_defecto(), saas.proteger_clinica() from public;
grant execute on function saas.puede_escribir(uuid), saas.clinica_por_defecto() to anon, authenticated, service_role;

commit;

-- === ROLLBACK ===
-- Ejecutar al final, después del rollback de 04, 03 y 02 (en ese orden).
-- begin;
-- drop table if exists public.billing_events;
-- drop table if exists public.sucursales;
-- drop table if exists saas.config;
-- drop table if exists saas.cambios;
-- drop table if exists public.clinics;
-- drop table if exists public.plans;
-- drop function if exists saas.proteger_clinica();
-- drop function if exists saas.puede_escribir(uuid);
-- drop function if exists saas.clinica_por_defecto();
-- drop schema if exists saas;
-- commit;
