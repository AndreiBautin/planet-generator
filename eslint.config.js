import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/**
 * The architecture and the determinism promise, as rules rather than prose.
 *
 *   ui/  →  render/  →  generation/
 *              ↑             ↑
 *            app/  ──────────┘
 *
 * `generation/` is pure: a seed and dials in, numbers out. It may import
 * nothing but itself and `shared/`, so it runs in Node, in a worker or in
 * a test identically — which is the whole of "the same link opens the
 * same planet".
 */
const generationBoundary = {
  patterns: [
    {
      group: ['three', 'three/*'],
      message:
        'generation/ is pure math. Rendering libraries belong in render/; generation hands it numbers.',
    },
    {
      group: ['@/render/*', '@/ui/*', '@/app/*', '../render/*', '../ui/*', '../app/*'],
      message:
        'generation/ may import only itself and shared/. Dependencies point inward: ui → render → generation.',
    },
  ],
}

const renderBoundary = {
  patterns: [
    {
      group: ['@/ui/*', '../ui/*'],
      message: 'render/ must not know about the controls. The UI drives render, never the reverse.',
    },
  ],
}

const appBoundary = {
  patterns: [
    {
      group: ['three', 'three/*', '@/render/*', '@/ui/*', '../render/*', '../ui/*'],
      message:
        'app/ is the link, config, clock and atlas model: pure, tested in Node. It may use generation/ and shared/, not the renderer or the controls.',
    },
  ],
}

const gameBoundary = {
  patterns: [
    {
      group: [
        'three',
        'three/*',
        '@/render/*',
        '@/ui/*',
        '@/app/*',
        '@/server/*',
        '../render/*',
        '../ui/*',
        '../app/*',
        '../server/*',
      ],
      message:
        'game/ is the survival rules, run by the server and read by the page: pure, tested in Node. It may use generation/ and shared/ only.',
    },
  ],
}

const serverBoundary = {
  patterns: [
    {
      group: [
        'three',
        'three/*',
        '@/render/*',
        '@/ui/*',
        '@/app/*',
        '../render/*',
        '../ui/*',
        '../app/*',
      ],
      message:
        'server/ is a stateless fetch Worker over game/: no renderer, no DOM, no page state.',
    },
  ],
}

const sharedBoundary = {
  patterns: [
    {
      group: ['@/*', '../*', 'three', 'three/*'],
      message: 'shared/ is the bottom layer: everything may import it, so it imports nothing.',
    },
  ],
}

/** Randomness and time are taken as parameters, never read from the world. */
const ambient = [
  {
    selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
    message:
      'Math.random breaks the seed promise: the same link must open the same planet. Take an Rng from generation/rng.',
  },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'No ambient clock. Take a Clock (app/clock.ts) so time can be held still in a test.',
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: 'No ambient clock. Take a Clock (app/clock.ts) so time can be held still in a test.',
  },
  {
    selector: "CallExpression[callee.object.name='performance'][callee.property.name='now']",
    message: 'No ambient clock. Take a Clock (app/clock.ts) so frame time can be driven in a test.',
  },
  {
    selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
    message: 'Read configuration through app/config.ts, which parses it totally with defaults.',
  },
]

export default tseslint.config(
  { ignores: ['dist', 'dist-server', 'coverage', 'node_modules'] },
  {
    files: ['**/*.ts', 'eslint.config.js'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-console': ['error'],
      'no-restricted-syntax': [
        'error',
        ...ambient,
        {
          selector: "NewExpression[callee.name='Worker']",
          message:
            'Workers are made in one place, render/builder.ts, which keeps only the newest build and caps the queue.',
        },
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'localStorage',
          message: 'Browser storage lives in ui/atlas-store.ts and ui/survival-store.ts only.',
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'window',
          property: 'localStorage',
          message: 'Browser storage lives in ui/atlas-store.ts and ui/survival-store.ts only.',
        },
      ],
    },
  },
  {
    files: ['src/generation/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', generationBoundary] },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', renderBoundary] },
  },
  {
    files: ['src/app/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', appBoundary] },
  },
  {
    files: ['src/game/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', gameBoundary] },
  },
  {
    files: ['src/server/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', serverBoundary] },
  },
  {
    files: ['src/shared/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', sharedBoundary] },
  },
  // The one place each forbidden thing is allowed to live.
  {
    files: ['src/shared/logger.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['src/ui/atlas-store.ts', 'src/ui/survival-store.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },
  {
    files: ['src/app/clock.ts', 'src/app/config.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  // Tests may build fixtures however they like; production code may not.
  {
    files: ['**/*.test.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['*.config.ts', '*.config.js'],
    languageOptions: { globals: globals.node },
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
)
