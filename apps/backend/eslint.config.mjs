import parser from '@typescript-eslint/parser';
import plugin from '@typescript-eslint/eslint-plugin';
export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  { files: ['**/*.ts'], languageOptions: { parser, parserOptions: { sourceType: 'module', ecmaVersion: 2022 }, globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly' } }, plugins: { '@typescript-eslint': plugin }, rules: { ...plugin.configs.recommended.rules, '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
];
