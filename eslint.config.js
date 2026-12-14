// ESLint for the EEMTS React layer (6.9.6, audit P2-10). Run: npm run lint
// TypeScript 7 has no JavaScript compiler API, so typescript-eslint cannot run yet; Babel parses the
// TypeScript and JSX here, and `tsc --noEmit` (npm run typecheck) stays the type checker.
import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
	{ ignores: ['eemts-ministry-tracker/**', 'node_modules/**', 'vendor/**', 'dist/**', 'frontend/tests/**'] },
	{
		files: ['frontend/src/**/*.{ts,tsx}'],
		languageOptions: {
			parser: babelParser,
			parserOptions: {
				requireConfigFile: false,
				babelOptions: {
					babelrc: false,
					configFile: false,
					presets: [['@babel/preset-typescript', { isTSX: true, allExtensions: true }], ['@babel/preset-react', { runtime: 'automatic' }]],
					parserOpts: { plugins: ['typescript', 'jsx'] },
				},
			},
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: { ...globals.browser },
		},
		plugins: { 'react-hooks': reactHooks },
		linterOptions: { reportUnusedDisableDirectives: 'error' },
		rules: {
			...js.configs.recommended.rules,
			// TypeScript owns these: Babel's scope analysis cannot see type-only uses or ambient globals.
			'no-undef': 'off',
			'no-unused-vars': 'off',
			'no-redeclare': 'off',
			'react-hooks/rules-of-hooks': 'error',
			'react-hooks/exhaustive-deps': 'warn',
			// Best-effort storage and feature probes deliberately swallow errors.
			'no-empty': ['error', { allowEmptyCatch: true }],
			eqeqeq: ['error', 'smart'],
			'no-eval': 'error',
			'no-implied-eval': 'error',
			'no-new-func': 'error',
			'no-script-url': 'error',
		},
	},
];
