-- Historial de pagos de Dentalink (oct 2023 - ago 2026), solo de consulta.
-- Va aparte de "pagos" a propósito: así no entra en cajas, liquidaciones, saldos a favor, deudas ni reportes.
create table if not exists public.pagos_dentalink (
  numero integer primary key,                -- "Nr pago" de Dentalink: impide cargar dos veces el mismo
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  nr_paciente integer,                       -- N° y nombre en Dentalink, para poder revisar el cruce
  nombre_dentalink text,
  fecha date not null,
  monto numeric not null check (monto >= 0),
  medio text not null,
  boleta text,
  referencia text,
  banco text,
  recibido_por text,
  abono_libre numeric not null default 0,
  detalle jsonb not null default '[]'::jsonb, -- [{prestacion, doctor, monto, tratamiento}]
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);
create index if not exists pagos_dentalink_paciente_idx on public.pagos_dentalink (paciente_id, fecha desc);

alter table public.pagos_dentalink enable row level security;
revoke all on public.pagos_dentalink from anon;
revoke update, delete, truncate on public.pagos_dentalink from authenticated;

create policy exige_dos_pasos on public.pagos_dentalink as restrictive for all to authenticated
  using ((select public.sesion_verificada())) with check ((select public.sesion_verificada()));
create policy caja_ve_pagos_dentalink on public.pagos_dentalink for select to authenticated
  using ((select public.get_my_rol()) in ('ADMIN', 'RECEPCIONISTA'));
create policy admin_carga_pagos_dentalink on public.pagos_dentalink for insert to authenticated
  with check ((select public.get_my_rol()) = 'ADMIN');
