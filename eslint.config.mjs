import next from 'eslint-config-next/core-web-vitals'
import ts from 'eslint-config-next/typescript'

// Código del SaaS: todas las reglas. Agregar aquí cada carpeta antigua que se vaya ordenando.
const ESTRICTO = [
  'config/**', 'lib/saas/**', 'lib/billing/**', 'lib/supabase.ts', 'lib/admin.ts', 'components/Saas/**', 'app/api/**', 'app/bienvenida/**', 'app/register/**',
  'app/administracion/configuracion/facturacion/**', 'app/administracion/configuracion/clinica/**', 'proxy.ts', 'tests/**',
]
// Código anterior al linter (2027-01): estas reglas marcaban unas 2.300 líneas que funcionan en producción. Corregirlas todas
// juntas es más riesgoso que dejarlas: se apagan aquí y siguen activas las que detectan errores reales (p. ej. rules-of-hooks).
const PENDIENTES = [
  '@typescript-eslint/no-explicit-any', '@typescript-eslint/no-unused-vars', '@typescript-eslint/no-unused-expressions', 'prefer-const',
  'react-hooks/exhaustive-deps', 'react-hooks/set-state-in-effect', 'react-hooks/refs', 'react-hooks/immutability', 'react-hooks/purity', 'react-hooks/preserve-manual-memoization',
  '@next/next/no-img-element', 'react/no-unescaped-entities', 'jsx-a11y/alt-text',
]

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'public/**', 'playwright-report/**', 'test-results/**'] },
  ...next,
  ...ts,
  { files: ['**/*.{ts,tsx,js,mjs}'], ignores: ESTRICTO, linterOptions: { reportUnusedDisableDirectives: 'off' }, rules: Object.fromEntries(PENDIENTES.map(r => [r, 'off'])) },
]
export default config
