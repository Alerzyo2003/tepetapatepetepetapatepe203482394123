// ¡PRECAUCIÓN! Este cliente tiene privilegios de administrador y se salta RLS. Solo servidor.
// Está limitado a la clínica del contexto (ver lib/saas/servidor.ts): fuera de él, las consultas fallan a propósito.
export { supabaseAdmin } from '@/lib/saas/servidor'
