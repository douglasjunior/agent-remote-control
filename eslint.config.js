import eslint from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { readdirSync } from 'node:fs';
import { defineConfig, globalIgnores } from 'eslint/config';
import importPlugin from 'eslint-plugin-import';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';


const modulesDir = 'packages/server/src/modules';
const moduleNames = readdirSync(modulesDir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);

const foreignAdapterZones = moduleNames.flatMap(owner => moduleNames
  .filter(other => other !== owner)
  .map(other => ({
    target: `${modulesDir}/${owner}`,
    from: `${modulesDir}/${other}/adapters`,
    message: `A module never reaches into another module's adapters: depend on its port (the owning module's *.module.ts binds the adapter) and import ${other}'s port from ports/.`,
  })));

const useCaseZones = moduleNames.map(name => ({
  target: `${modulesDir}/${name}/use-cases`,
  from: `${modulesDir}/${name}/adapters`,
  message: 'A use case depends on ports, never on adapters: inject the port with @Inject(IMyPort); the module binds the adapter.',
}));

const layerZones = moduleNames.flatMap(name => [
  ...['ports', 'models'].flatMap(folder => ['adapters', 'use-cases', 'handlers', 'services'].map(layer => ({
    target: `${modulesDir}/${name}/${folder}`,
    from: `${modulesDir}/${name}/${layer}`,
    message: `${folder}/ describes contracts and data and never depends on ${layer}/: move what it needs into ports/ or models/, or invert the dependency through a port.`,
  }))),
]);

const testFiles = ['**/*.spec.{ts,tsx}', '**/*.e2e-spec.ts', '**/testing/**', 'packages/web-app/src/test/**', 'packages/server/test/**'];

const testImportPatterns = [{
  group: ['**/*.spec', '**/*.spec.*', '**/*.e2e-spec*', '**/testing/**', '**/test/**'],
  message: 'Production code never imports specs, stubs or fixtures: keep them in the spec that needs them, or move the code out of testing/ when production needs it.',
}];

const packageImportBan = (names, message) => ({
  group: names.flatMap(name => [name, `${name}/*`]),
  message,
});

export default defineConfig([
  globalIgnores([
    '**/node_modules/',
    'packages/*/dist/',
    'packages/*/dist-p2p/',
    'packages/*/build/',
    'packages/*/release/',
    'packages/*/coverage/',
    'packages/server/templates/',
    'packages/desktop/store/generator/',
    '**/.eslintcache/',
    '**/.tsbuildinfo/',
    'scripts/',
    'workspaces/',
  ]),
  {
    settings: {
      'import/resolver': {
        typescript: {
          project: ['packages/*/tsconfig.json', 'packages/desktop/src/renderer/tsconfig.json'],
          conditionNames: ['source', 'types', 'import', 'default'],
        },
      },
    },
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  tseslint.configs.stylistic,
  stylistic.configs.recommended,
  importPlugin.flatConfigs.recommended,
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@stylistic/operator-linebreak': ['error', 'before', { overrides: { '=': 'after' } }],
      '@stylistic/switch-colon-spacing': ['error', { after: true, before: false }],
      '@stylistic/indent': ['error', 2, { SwitchCase: 1 }],
      '@stylistic/jsx-indent-props': ['error', 2],
      '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: true }],
      '@stylistic/member-delimiter-style': [
        'error',
        {
          multiline: { delimiter: 'semi', requireLast: true },
          singleline: { delimiter: 'semi', requireLast: false },
        },
      ],
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/quote-props': ['error', 'as-needed'],
      '@stylistic/comma-dangle': ['error', 'always-multiline'],
      '@stylistic/no-multiple-empty-lines': ['error', { max: 2, maxEOF: 1, maxBOF: 0 }],
      '@stylistic/function-paren-newline': ['error', 'multiline-arguments'],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/consistent-type-definitions': ['off'],
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      'object-shorthand': ['error'],
      indent: 'off',
      'array-bracket-newline': ['error', { multiline: true }],
      'comma-dangle': 'off',
      'no-multi-spaces': 'error',
      'object-curly-newline': [
        'error',
        {
          ObjectExpression: { multiline: true, consistent: true },
          ObjectPattern: { multiline: true, consistent: true },
          ImportDeclaration: { multiline: true, consistent: true },
          ExportDeclaration: { multiline: true, consistent: true },
        },
      ],
      'object-curly-spacing': ['error', 'always'],
      'space-in-parens': ['error', 'never'],
      'space-infix-ops': 'error',
      'import/order': [
        'error',
        {
          groups: [
            ['builtin', 'external'],
            'parent',
            'sibling',
            'index',
          ],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import/no-unresolved': [
        'error',
        { ignore: ['^/'] },
      ],
      'import/newline-after-import': ['error', { count: 2 }],
      'import/enforce-node-protocol-usage': ['error', 'always'],
      'import/extensions': [
        'error',
        'ignorePackages',
        {
          js: 'always',
          mjs: 'always',
          cjs: 'always',
          ts: 'never',
          tsx: 'never',
        },
      ],
    },
  },
  {
    files: ['packages/{web,web-app}/**/*.{ts,tsx}', 'packages/desktop/src/renderer/**/*.{ts,tsx}'],
    extends: [react.configs.flat.recommended, react.configs.flat['jsx-runtime'], reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    settings: {
      react: { version: 'detect' },
    },
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': ['error'],
      'no-restricted-properties': [
        'error', {
          object: 'crypto',
          property: 'randomUUID',
          message: 'crypto.randomUUID exists only in secure contexts, and the web app also runs over plain HTTP on a local network: use randomId from lib/random-id.',
        },
        {
          object: 'navigator',
          property: 'clipboard',
          message: 'navigator.clipboard exists only in secure contexts, and the web app also runs over plain HTTP on a local network: use copyText from lib/copy-text.',
        },
      ],
    },
  },
  {
    files: ['packages/server/src/**/*.ts'],
    ignores: [
      '**/*.spec.ts',
      '**/testing/**',
      'packages/server/src/env-config.ts',
      'packages/server/src/modules/settings/**',
      'packages/server/src/modules/paths/**',
      // Read variables that are not settings: the folders of the system and the terminal's colors.
      'packages/server/src/modules/agent/adapters/node-file-system.adapter.ts',
      'packages/server/src/modules/way-in/adapters/process-terminal.adapter.ts',
    ],
    rules: {
      'no-restricted-properties': [
        'error', {
          object: 'process',
          property: 'env',
          message: 'Read a setting through IRuntimeSettingsPort, whose catalog lists every variable the server reads, or a path through the paths module.',
        },
      ],
    },
  },
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': ['error', {
        zones: [
          ...layerZones,
          ...useCaseZones,
          ...foreignAdapterZones,
          ...['web-app', 'web', 'desktop'].map(client => ({
            target: `packages/${client}/src`,
            from: 'packages/server',
            message: 'A client talks to the server only through the contract in @agent-remote-control/protocol.',
          })),
          {
            target: 'packages/protocol/src',
            from: ['packages/server', 'packages/web-app', 'packages/web', 'packages/desktop', 'packages/p2p-server'],
            message: 'protocol is the shared contract and depends on no other package of the repository.',
          },
          {
            target: 'packages/server/src',
            from: ['packages/web-app', 'packages/web', 'packages/desktop'],
            message: 'The server never depends on a client: share the contract through @agent-remote-control/protocol.',
          },
          {
            target: ['packages/desktop/src/*.ts', 'packages/desktop/src/!(renderer)/**'],
            from: 'packages/desktop/src/renderer',
            message: 'The main process never imports the renderer: the two sides talk through the bridge contract in @agent-remote-control/protocol/desktop-api.',
          },
          {
            target: 'packages/desktop/src/renderer',
            from: ['packages/desktop/src/*.ts', 'packages/desktop/src/!(renderer)/**'],
            message: 'The renderer never imports main-process files: share the contract through @agent-remote-control/protocol/desktop-api.',
          },
        ],
      }],
    },
  },
  {
    // Specs of a use case may drive a real adapter of its module (an in-memory store, an in-memory SQLite database).
    files: ['packages/*/src/**/*.spec.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': ['error', {
        zones: [
          ...layerZones,
          ...foreignAdapterZones,
          ...['web-app', 'web', 'desktop'].map(client => ({
            target: `packages/${client}/src`,
            from: 'packages/server',
            message: 'A client talks to the server only through the contract in @agent-remote-control/protocol.',
          })),
          {
            target: 'packages/protocol/src',
            from: ['packages/server', 'packages/web-app', 'packages/web', 'packages/desktop', 'packages/p2p-server'],
            message: 'protocol is the shared contract and depends on no other package of the repository.',
          },
          {
            target: 'packages/server/src',
            from: ['packages/web-app', 'packages/web', 'packages/desktop'],
            message: 'The server never depends on a client: share the contract through @agent-remote-control/protocol.',
          },
          {
            target: ['packages/desktop/src/*.ts', 'packages/desktop/src/!(renderer)/**'],
            from: 'packages/desktop/src/renderer',
            message: 'The main process never imports the renderer: the two sides talk through the bridge contract in @agent-remote-control/protocol/desktop-api.',
          },
          {
            target: 'packages/desktop/src/renderer',
            from: ['packages/desktop/src/*.ts', 'packages/desktop/src/!(renderer)/**'],
            message: 'The renderer never imports main-process files: share the contract through @agent-remote-control/protocol/desktop-api.',
          },
        ],
      }],
    },
  },
  ...[
    {
      files: ['packages/web-app/src/**/*.{ts,tsx}', 'packages/web/src/**/*.{ts,tsx}', 'packages/desktop/src/**/*.{ts,tsx}'],
      packages: ['@agent-remote-control/server'],
      message: 'A client talks to the server only through the contract in @agent-remote-control/protocol.',
    },
    {
      files: ['packages/protocol/src/**/*.ts'],
      packages: ['server', 'web-app', 'web', 'desktop', 'p2p-server'].map(name => `@agent-remote-control/${name}`),
      message: 'protocol depends on no other package of the repository.',
    },
    {
      files: ['packages/server/src/**/*.ts'],
      packages: ['web-app', 'web', 'desktop'].map(name => `@agent-remote-control/${name}`),
      message: 'The server never depends on a client: share the contract through @agent-remote-control/protocol.',
    },
    {
      files: ['packages/p2p-server/src/**/*.ts'],
      packages: [],
      message: '',
    },
  ].flatMap(({ files, packages, message }) => {
    const patterns = packages.length ? [packageImportBan(packages, message)] : [];
    return [
      { files, rules: { 'no-restricted-imports': ['error', { patterns }] } },
      { files, ignores: testFiles, rules: { 'no-restricted-imports': ['error', { patterns: [...patterns, ...testImportPatterns] }] } },
    ];
  }),
  {
    files: ['packages/*/src/**/index.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'Program',
        message: 'Barrel files (index.ts) are banned: delete this file and import each symbol from the file that defines it.',
      }],
    },
  },
  {
    files: ['packages/desktop/src/windows/**/*.{js,cjs}'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['packages/web-app/src/components/ui/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['**/*.spec.{ts,tsx}', '**/*.e2e-spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          'CallExpression[callee.name="it"]',
          'CallExpression[callee.object.name="it"]',
          'CallExpression[callee.callee.object.name="it"]',
        ].flatMap(test => [
          {
            selector: `${test} > Literal.arguments:first-child[value!=/^should /]`,
            message: 'A test name starts with "should" followed by the expected behavior.',
          },
          {
            selector: `${test} > TemplateLiteral.arguments:first-child > TemplateElement.quasis:first-child[value.raw!=/^should /]`,
            message: 'A test name starts with "should" followed by the expected behavior.',
          },
        ]),
      ],
    },
  },
  {
    files: ['**/*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
]);
