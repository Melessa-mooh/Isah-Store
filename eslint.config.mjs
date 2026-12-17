import parser from '@typescript-eslint/parser'
import typescript from '@typescript-eslint/eslint-plugin'

export default [
  {
    files: ['src/**/*.{ts,tsx}', 'server/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { '@typescript-eslint': typescript },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { ignoreRestSiblings: true },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-debugger': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-unsafe-finally': 'error',
      'no-async-promise-executor': 'error',
      'no-cond-assign': 'error',
      'no-self-assign': 'error',
      'no-constant-binary-expression': 'error',
    },
  },
]
