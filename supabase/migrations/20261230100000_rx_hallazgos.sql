-- Hallazgos de cada radiografía: lo que propone la IA y lo que corrige y confirma el doctor.
create table if not exists public.rx_hallazgos (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null unique references public.documentos_pacientes(id) on delete cascade,
  paciente_id uuid,                              -- lo pone la base desde el documento
  tipo_rx text not null check (tipo_rx in ('panoramica', 'periapical')),
  modelo text,                                   -- versión del modelo que leyó la radiografía
  ia jsonb,                                      -- lo que dijo la IA, sin tocar: sirve para comparar y entrenar después
  hallazgos jsonb not null default '[]'::jsonb,  -- cómo quedó después de revisarla
  revisada boolean not null default false,
  actualizado_por uuid,
  actualizado_nombre text,
  actualizado_en timestamptz not null default now(),
  check (jsonb_typeof(hallazgos) = 'array' and pg_column_size(hallazgos) < 200000 and coalesce(pg_column_size(ia), 0) < 200000)
);
create index if not exists rx_hallazgos_paciente_idx on public.rx_hallazgos (paciente_id);

-- Quién y cuándo lo pone la base, no el navegador
create or replace function public.firmar_rx_hallazgos() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  select d.paciente_id into new.paciente_id from documentos_pacientes d where d.id = new.documento_id;
  new.actualizado_por := auth.uid();
  select p.nombre_completo into new.actualizado_nombre from perfiles p where p.id = auth.uid();
  new.actualizado_en := now();
  return new;
end $$;
revoke all on function public.firmar_rx_hallazgos() from public, anon, authenticated;
create trigger firmar before insert or update on public.rx_hallazgos for each row execute function public.firmar_rx_hallazgos();
create trigger historial_ficha after update or delete on public.rx_hallazgos for each row execute function public.guardar_historial_ficha();

alter table public.rx_hallazgos enable row level security;
revoke all on public.rx_hallazgos from anon;
revoke delete, truncate on public.rx_hallazgos from authenticated;

create policy exige_dos_pasos on public.rx_hallazgos as restrictive for all to authenticated
  using ((select public.sesion_verificada())) with check ((select public.sesion_verificada()));
create policy personal_ve_rx_hallazgos on public.rx_hallazgos for select to authenticated
  using ((select public.get_my_rol()) in ('ADMIN', 'RECEPCIONISTA', 'DENTISTA', 'ASISTENTE'));
create policy doctor_crea_rx_hallazgos on public.rx_hallazgos for insert to authenticated
  with check ((select public.get_my_rol()) in ('ADMIN', 'DENTISTA'));
create policy doctor_corrige_rx_hallazgos on public.rx_hallazgos for update to authenticated
  using ((select public.get_my_rol()) in ('ADMIN', 'DENTISTA')) with check ((select public.get_my_rol()) in ('ADMIN', 'DENTISTA'));
