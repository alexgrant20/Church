import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const gitignorePath = path.resolve(import.meta.dirname, '../../.gitignore');
const useComponent = 'Use a component from $lib/components';
const inputType = '/^(date|file|number)$/i';

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		files: ['**/eslint-fixtures/**/*.svelte'],
		languageOptions: { parserOptions: { projectService: false } }
	},
	{
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-restricted-html-elements': [
				'error',
				{ elements: ['select'], message: useComponent }
			],
			'no-restricted-syntax': [
				'error',
				{
					selector:
						"SvelteElement[kind='html'][name.name='input'] > SvelteStartTag > " +
						"SvelteAttribute[key.name='type']" +
						`:matches([value.0.value=${inputType}], [value.0.expression.value=${inputType}])`,
					message: 'Native date, file, and number inputs are forbidden. ' + useComponent
				}
			]
		}
	},
	{
		files: ['**/src/routes/**/*.svelte', '**/eslint-fixtures/**/*.svelte'],
		rules: {
			'svelte/no-restricted-html-elements': [
				'error',
				{
					elements: ['button', 'input', 'select', 'textarea', 'table', 'dialog'],
					message: useComponent
				}
			]
		}
	}
);
