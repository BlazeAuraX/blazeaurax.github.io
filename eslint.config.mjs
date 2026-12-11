// Reglas de estilo para el JavaScript del portafolio (reglas recomendadas de ESLint).
// Revisar con:  npm i -D eslint @eslint/js globals  y luego  npx eslint .
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/**', '**/demo/assets/**', '**/vendor/**', '**/dist/**', '08-bi-ventas/dashboard/datos.js', '12-torneos/frontend/**', '12-torneos/demo/**'] },
  js.configs.recommended,
  {
    // Código que corre en el navegador.
    files: ['sitio/**/*.js', '03-cotizador-3d/**/*.js', '08-bi-ventas/dashboard/**/*.js',
      '**/demo/**/*.js', '**/frontend/src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // Archivos clásicos (no módulos) que comparten variables globales entre sí.
    files: ['sitio/*.js', '03-cotizador-3d/*.js', '08-bi-ventas/dashboard/*.js', '**/demo/app.js'],
    languageOptions: {
      sourceType: 'script',
      // Función compartida de sitio/aviso-demo.js que usan las demos.
      globals: { marcarActualizado: 'readonly' },
    },
  },
  {
    // Código que corre en Node.js.
    files: ['02-api-tickets/**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
  },
  {
    rules: {
      // React se importa por convención aunque el JSX moderno no lo exija.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^React$' }],
      // `x == null` es el modismo para null o undefined; el resto exige ===.
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
];
