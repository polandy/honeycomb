// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { recommended } from '@nextcloud/eslint-config'
import tseslint from 'typescript-eslint'
import { checkMessageForm } from './scripts/eslint-rules/message-form.mjs'
import noMagicString, { COMPARED_MESSAGE, REPEATED_MESSAGE } from './scripts/eslint-rules/no-magic-string.mjs'
import noNativeTitle, { MESSAGE as NATIVE_TITLE } from './scripts/eslint-rules/no-native-title.mjs'
import noRawErrorText, { MESSAGE as RAW_ERROR_TEXT } from './scripts/eslint-rules/no-raw-error-text.mjs'
import noSourceRead, { MESSAGE as SOURCE_READ } from './scripts/eslint-rules/no-source-read.mjs'
import noTypeAssertion, { DOUBLE_MESSAGE, PLAIN_MESSAGE } from './scripts/eslint-rules/no-type-assertion.mjs'

const DOC = 'docs/dev/lint-rules.md'
const TYPESCRIPT_FILES = ['**/*.ts', '**/*.vue']
const LOGIC_FILES = ['src/logic/**/*.ts']
const TEST_FILES = ['tests/**/*.ts']

// The folders of src/ a folder may import besides itself and the layers (docs/dev/03-coding-standards.md §3.6).
const LAYERS = ['logic', 'api', 'shared', 'components']
const DOMAINS = ['cull', 'edit', 'folders', 'grid', 'hashes', 'immich', 'loupe', 'move', 'series', 'settings', 'sidecars', 'statistics', 'trash']
const FOLDER_IMPORTS = {
	logic: [],
	shared: ['logic'],
	api: ['logic', 'shared', 'hashes'],
	cull: [...LAYERS, 'folders', 'grid', 'hashes', 'loupe', 'move', 'series', 'settings', 'sidecars', 'statistics', 'trash'],
	edit: [...LAYERS, 'cull', 'loupe', 'settings', 'sidecars'],
	folders: LAYERS,
	grid: LAYERS,
	hashes: LAYERS,
	immich: [...LAYERS, 'cull', 'settings'],
	loupe: [...LAYERS, 'hashes', 'series', 'settings'],
	move: [...LAYERS, 'trash'],
	series: [...LAYERS, 'hashes'],
	settings: LAYERS,
	sidecars: LAYERS,
	statistics: [...LAYERS, 'settings'],
	trash: LAYERS,
	components: ['logic', 'api', 'shared', ...DOMAINS],
}
const FOLDERS = ['app', ...Object.keys(FOLDER_IMPORTS)]

/**
 * The import pattern that keeps a folder out of the folders it does not list.
 *
 * @param {string} folder the folder under src/
 * @param {number} depth how many levels below src/ the importing file lies
 */
function folderPattern(folder, depth = 1) {
	const forbidden = FOLDERS.filter((other) => other !== folder && !FOLDER_IMPORTS[folder].includes(other))
	return { regex: `^(\\.\\./){${depth},}(${forbidden.join('|')})/`, message: `src/${folder} imports a folder it does not list. Use src/shared or src/logic, or list the folder in FOLDER_IMPORTS instead (${DOC}#folder-imports).` }
}

const WALL_CLOCK = [
	{ selector: 'CallExpression[callee.object.name="Date"][callee.property.name="now"]', message: `Do not read the wall clock. Use an injected clock instead (${DOC}#wall-clock).` },
	{ selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message: `Do not read the wall clock. Use an injected clock instead (${DOC}#wall-clock).` },
]

const RANDOMNESS = { selector: 'CallExpression[callee.object.name="Math"][callee.property.name="random"]', message: `Do not call Math.random. Use an injected random source instead (${DOC}#randomness).` }
const MODULE_MOCK = { selector: 'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/]', message: `Do not mock a module. Inject the dependency and use a fake instead, as tests/js/cull-flow.flag-sync.test.ts does with cullWith (${DOC}#module-mocks).` }
const TIMERS = { selector: 'CallExpression[callee.name=/^set(Timeout|Interval)$/]', message: `Do not wait on a timer in a test. Use fake timers or a wait on a visible state instead (${DOC}#timing-waits).` }

// The l10n extractor reads only literals, and a message function must get a translated string (ADR 0007).
const UNTRANSLATABLE = [
	{ selector: 'CallExpression[callee.name="t"]:not([arguments.0.value="honeycomb"][arguments.1.type="Literal"])', message: `t() needs literal arguments. Use t('honeycomb', 'literal text', { name }) instead (${DOC}#translatable-strings).` },
	{ selector: 'CallExpression[callee.name="n"]:not([arguments.0.value="honeycomb"][arguments.1.type="Literal"][arguments.2.type="Literal"])', message: `n() needs literal arguments. Use n('honeycomb', 'singular', 'plural', count) instead (${DOC}#translatable-strings).` },
	{ selector: 'CallExpression[callee.name=/^show(Error|Warning|Info|Success|Message|Undo)$/][arguments.0.type=/^(Literal|TemplateLiteral)$/]', message: `A message function got a raw string. Use a t() or n() string instead (${DOC}#message-translated).` },
]

const FORBIDDEN_PROPERTIES = [
	{ property: 'innerHTML', message: `Do not assign HTML. Use textContent, built nodes or a template binding instead (${DOC}#raw-html).` },
	{ property: 'outerHTML', message: `Do not assign HTML. Use textContent, built nodes or a template binding instead (${DOC}#raw-html).` },
	{ property: 'waitForTimeout', message: `Do not sleep in a test. Use an expect on a visible state instead (${DOC}#wait-for-timeout).` },
]

export default checkMessageForm([
	{ ignores: ['docs/dev/mockup/**', 'vendor/**', 'coverage/**', 'js/**'] },
	...recommended,
	{
		files: TYPESCRIPT_FILES,
		languageOptions: {
			parserOptions: {
				projectService: {
					// Lets tests/js/conventions lint snippets under paths that do not exist yet.
					allowDefaultProject: ['src/*/example.ts', 'src/*/ExampleView.vue', 'tests/js/example.test.ts', 'tests/js/conventions/example.test.ts'],
					maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING: 16,
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.vue'],
			},
		},
		rules: {
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-floating-promises': 'error',
			'@typescript-eslint/no-misused-promises': 'error',
			'@typescript-eslint/no-unused-vars': ['error', {
				argsIgnorePattern: '^_',
				varsIgnorePattern: '^_',
				caughtErrorsIgnorePattern: '^_',
			}],
			'jsdoc/require-param': 'off',
			'no-restricted-properties': ['error', ...FORBIDDEN_PROPERTIES],
			'no-restricted-syntax': ['error', ...UNTRANSLATABLE],
		},
	},
	{
		files: ['src/**/*.ts', 'src/**/*.vue'],
		plugins: { honeycomb: { rules: { 'no-raw-error-text': noRawErrorText } } },
		rules: {
			'honeycomb/no-raw-error-text': 'error',
			// `void` hides a rejection; name the work with fireAndLog.
			'@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
		},
	},
	{
		files: ['src/**/*.ts', 'src/**/*.vue'],
		plugins: { literals: noMagicString },
		rules: { 'literals/no-magic-string': 'error' },
	},
	{
		files: TYPESCRIPT_FILES,
		plugins: { assertions: noTypeAssertion },
		rules: { 'assertions/no-double-assertion': 'error' },
	},
	{
		files: ['src/**/*.ts', 'src/**/*.vue'],
		plugins: { assertions: noTypeAssertion },
		rules: { 'assertions/no-plain-assertion': 'error' },
	},
	{
		files: ['src/**/*.vue'],
		plugins: { tooltips: noNativeTitle },
		rules: { 'tooltips/no-native-title': 'error' },
	},
	{
		files: ['**/*.vue'],
		rules: {
			'vue/no-v-html': 'error',
			// A prop that is on by default is a deliberate API here; the rule only allows false.
			'vue/no-boolean-default': 'off',
			'vue/no-bare-strings-in-template': 'error',
			'vue/no-restricted-syntax': ['error', ...UNTRANSLATABLE],
		},
	},
	{
		files: LOGIC_FILES,
		rules: {
			'no-restricted-syntax': ['error', ...WALL_CLOCK, RANDOMNESS],
		},
	},
	// By depth: from src/logic/xmp/, `../edit/` is src/logic/edit and only `../../edit/` is src/edit.
	...[1, 2, 3].map((depth) => ({
		files: [`src/logic/${'*/'.repeat(depth - 1)}**/*.ts`],
		rules: {
			'no-restricted-imports': ['error', {
				patterns: [{
					group: ['vue', 'pinia', '@nextcloud/*', 'axios'],
					message: `Logic modules stay pure (ADR 0006). Use a component or store to wire this import instead (${DOC}#logic-purity).`,
				}, folderPattern('logic', depth)],
			}],
		},
	})),
	...Object.keys(FOLDER_IMPORTS).filter((folder) => folder !== 'logic').map((folder) => ({
		files: [`src/${folder}/**/*.ts`, `src/${folder}/**/*.vue`],
		rules: { 'no-restricted-imports': ['error', { patterns: [folderPattern(folder)] }] },
	})),
	{
		files: TEST_FILES,
		rules: {
			'no-restricted-syntax': ['error', ...WALL_CLOCK, TIMERS, MODULE_MOCK],
		},
	},
	{
		files: ['tests/js/**/*.ts'],
		ignores: ['tests/js/conventions/**'],
		plugins: { tests: { rules: { 'no-source-read': noSourceRead } } },
		rules: { 'tests/no-source-read': 'error' },
	},
	{
		files: ['**/*.js', '**/*.mjs'],
		...tseslint.configs.disableTypeChecked,
	},
], [NATIVE_TITLE, RAW_ERROR_TEXT, SOURCE_READ, DOUBLE_MESSAGE, PLAIN_MESSAGE, COMPARED_MESSAGE, REPEATED_MESSAGE], new URL('./docs/dev/lint-rules.md', import.meta.url).pathname)
