import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { DIAS_GRACIA, DIAS_PRUEBA, PLANES, planDe } from '@/config/plans'
import { checkPlanLimit, impedimentosParaPlan, planIncluye } from '@/lib/saas/limites'

test.describe('límites', () => {
  // plan, recurso, usados, ¿cabe uno más?, plan sugerido
  const casos = [
    ['basic', 'profesionales', 1, true, null], ['basic', 'profesionales', 2, false, 'pro'], ['basic', 'sucursales', 1, false, 'pro'],
    ['basic', 'profesionales', 10, false, 'enterprise'],
    ['trial', 'profesionales', 9, true, null], ['trial', 'profesionales', 10, false, 'enterprise'],
    ['pro', 'profesionales', 9, true, null], ['pro', 'profesionales', 10, false, 'enterprise'], ['pro', 'sucursales', 2, true, null], ['pro', 'sucursales', 3, false, 'enterprise'],
    ['enterprise', 'profesionales', 5000, true, null], ['enterprise', 'sucursales', 5000, true, null],
  ] as const
  for (const [plan, recurso, usados, permitido, planSugerido] of casos) test(`${plan}: ${usados} ${recurso}, uno más → ${permitido ? 'sí' : 'no'}`, () => {
    expect(checkPlanLimit({ plan, recurso, usados })).toMatchObject({ permitido, planSugerido })
  })
  test('el tercer profesional en Básico explica el límite', () => expect(checkPlanLimit({ plan: 'basic', recurso: 'profesionales', usados: 2 }).mensaje).toBe('Tu plan Básico permite 2 profesionales activos.'))
  test('un plan desconocido usa el más restringido', () => { expect(planDe('inventado').id).toBe('basic'); expect(planDe(null).id).toBe('basic') })
  test('no deja bajar a un plan donde no cabe lo que ya hay', () => {
    expect(impedimentosParaPlan('basic', { profesionales: 3, sucursales: 1 })).toHaveLength(1)
    expect(impedimentosParaPlan('basic', { profesionales: 2, sucursales: 1 })).toEqual([])
    expect(impedimentosParaPlan('enterprise', { profesionales: 99, sucursales: 99 })).toEqual([])
  })
  test('funciones por plan', () => {
    for (const p of Object.values(PLANES)) expect(planIncluye(p.id, 'recordatorios'), p.id).toBe(true) // Administración completa en todos
    expect(planIncluye('basic', 'reportes_avanzados')).toBe(false)
    expect(planIncluye('pro', 'exportacion_masiva')).toBe(false)
    expect(planIncluye('enterprise', 'exportacion_masiva')).toBe(true)
  })
})

test('la base aplica los mismos límites que la app', () => {
  const sql = readFileSync('supabase/migrations/01_create_clinics_and_plans.sql', 'utf8')
  const num = (x: string) => (x === 'null' ? null : Number(x))
  for (const p of Object.values(PLANES)) {
    const m = sql.match(new RegExp(`\\('${p.id}',\\s*'([^']+)',\\s*(\\d+|null),\\s*(\\d+|null),\\s*'(\\{.*?\\})'\\)`))
    expect(m, `plan ${p.id} en 01`).not.toBeNull()
    expect({ nombre: m![1], limites: { profesionales: num(m![2]), sucursales: num(m![3]) }, funciones: JSON.parse(m![4]) }).toEqual({ nombre: p.nombre, limites: p.limites, funciones: p.funciones })
  }
  expect(sql).toContain(`interval '${DIAS_GRACIA} days'`)
  expect(sql).toContain(`interval '${DIAS_PRUEBA} days'`)
})
