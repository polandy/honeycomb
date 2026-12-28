// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Linter } from 'eslint'

import { ESLint } from 'eslint'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const LOGIC_FILE = 'src/logic/example.ts'
const COMPONENT_HELPER_FILE = 'src/components/example.ts'
const TEST_FILE = 'tests/js/example.test.ts'
const UNIT_TEST_FILE = 'tests/js/example.test.ts'
const CONVENTIONS_TEST_FILE = 'tests/js/conventions/example.test.ts'
const COMPONENT_FILE = 'src/components/ExampleView.vue'

// An empty tsconfig here keeps the project service from loading the whole repository for a snippet.
const SNIPPET_ROOT = resolve(import.meta.dirname, 'snippets')
const CONFIG_FILE = resolve(import.meta.dirname, '../../../eslint.config.mjs')
const { default: config } = await import(pathToFileURL(CONFIG_FILE).href) as { default: Linter.Config[] }

/** The repository's config, rooted at the snippet folder. */
function snippetConfig(): Linter.Config[] {
	return config.map((entry) => {
		const parserOptions = entry.languageOptions?.parserOptions
		return {
			...entry,
			basePath: SNIPPET_ROOT,
			...(parserOptions ? { languageOptions: { ...entry.languageOptions, parserOptions: { ...parserOptions, tsconfigRootDir: SNIPPET_ROOT } } } : {}),
		}
	})
}

const eslint = new ESLint({ cwd: SNIPPET_ROOT, overrideConfigFile: true, overrideConfig: snippetConfig() })

async function ruleIds(code: string, filePath: string): Promise<string[]> {
	const [result] = await eslint.lintText(code, { filePath: resolve(SNIPPET_ROOT, filePath) })
	return (result?.messages ?? []).map((message) => message.ruleId ?? message.message)
}

/** A component whose template holds only the control. */
const componentWith = (control: string) => `<script setup lang="ts">\nconst name = 'x'\n</script>\n\n<template>\n\t${control}\n</template>\n`

describe('eslint conventions', { timeout: 30_000 }, () => {
	it('accepts a documented pure logic module', async () => {
		const code = '/** Counts the pictures that are decided. */\n'
			+ 'export function countDecided(flags: readonly string[]): number {\n'
			+ '\treturn flags.filter((flag) => flag !== \'\').length\n}\n'

		expect(await ruleIds(code, LOGIC_FILE)).toEqual([])
	})

	it.each([
		['the wall clock', 'Date.now()'],
		['the current date', 'new Date()'],
		['randomness', 'Math.random()'],
	])('forbids %s in a logic module', async (_name, expression) => {
		const code = `/** Reads it. */\nexport function read(): unknown {\n\treturn ${expression}\n}\n`

		expect(await ruleIds(code, LOGIC_FILE)).toContain('no-restricted-syntax')
	})

	it.each([
		['vue', 'import { ref } from \'vue\''],
		['a Nextcloud package', 'import axios from \'@nextcloud/axios\''],
	])('forbids importing %s in a logic module', async (_name, statement) => {
		const code = `${statement}\n\n/** Uses it. */\nexport const used = [${statement.includes('ref') ? 'ref' : 'axios'}]\n`

		expect(await ruleIds(code, LOGIC_FILE)).toContain('no-restricted-imports')
	})

	it.each([
		['setTimeout', 'setTimeout(() => {}, 10)'],
		['the wall clock', 'Date.now()'],
		['a Playwright timeout wait', 'page.waitForTimeout(10)'],
	])('forbids %s in a test', async (_name, statement) => {
		const code = `declare const page: { waitForTimeout(ms: number): Promise<void> }\nexport async function run(): Promise<void> {\n\tawait Promise.resolve(${statement})\n}\n`

		expect(await ruleIds(code, TEST_FILE)).toEqual(expect.arrayContaining([expect.stringMatching(/^no-restricted-(syntax|properties)$/)]))
	})

	it.each([
		['vi.mock', 'vi.mock(\'./dep.ts\')'],
		['vi.doMock', 'vi.doMock(\'./dep.ts\')'],
	])('forbids %s in a test', async (_name, statement) => {
		const code = `import { vi } from 'vitest'\n\n${statement}\n`

		expect(await ruleIds(code, TEST_FILE)).toContain('no-restricted-syntax')
	})

	it('allows vi.fn and vi.spyOn in a test', async () => {
		const code = 'import { vi } from \'vitest\'\n\nexport const fake = vi.fn()\nexport const spy = vi.spyOn(console, \'info\')\n'

		expect(await ruleIds(code, TEST_FILE)).toEqual([])
	})

	it('forbids writing HTML into the DOM', async () => {
		const code = '/** Renders it. */\nexport function render(element: { innerHTML: string }): void {\n\telement.innerHTML = \'<b>x</b>\'\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('no-restricted-properties')
	})

	it('forbids any', async () => {
		const code = '/** Echoes it. */\nexport function echo(value: any): unknown {\n\treturn value\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('@typescript-eslint/no-explicit-any')
	})

	it('forbids a dropped promise', async () => {
		const code = '/** Saves it. */\nexport function save(write: () => Promise<void>): void {\n\twrite()\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('@typescript-eslint/no-floating-promises')
	})

	it('forbids swallowing an error', async () => {
		const code = '/** Tries it. */\nexport function attempt(run: () => void): void {\n\ttry {\n\t\trun()\n\t} catch {\n\t}\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('no-empty')
	})

	it.each([
		['as unknown as', 'value as unknown as string'],
		['as any as', 'value as any as string'],
		['a three-link chain', 'value as unknown as object as string'],
	])('forbids %s in a source file and a test, once per chain', async (_name, expression) => {
		const code = `/** Reads it. */\nexport function read(value: number): string {\n\treturn ${expression}\n}\n`

		for (const file of [COMPONENT_HELPER_FILE, TEST_FILE]) {
			expect((await ruleIds(code, file)).filter((id) => id === 'assertions/no-double-assertion')).toEqual(['assertions/no-double-assertion'])
		}
	})

	it('forbids a plain assertion without a reason in a source file', async () => {
		const code = '/** Reads it. */\nexport function read(value: unknown): string {\n\treturn value as string\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('assertions/no-plain-assertion')
	})

	it.each([
		['a line comment with a reason', 'value as string // cast: checked by the caller'],
		['as const', '`${value}` as const'],
	])('accepts a plain assertion with %s', async (_name, expression) => {
		const code = `/** Reads it. */\nexport function read(value: unknown): string {\n\treturn ${expression}\n}\n`

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).not.toContain('assertions/no-plain-assertion')
	})

	it.each([
		['an empty reason', 'value as string // cast:'],
		['a reason on another line', '// cast: checked by the caller\n\treturn value as string'],
		['a block comment', 'value as string /* cast: checked */'],
	])('forbids a plain assertion with %s', async (_name, expression) => {
		const code = `/** Reads it. */\nexport function read(value: unknown): string {\n\treturn ${expression}\n}\n`

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('assertions/no-plain-assertion')
	})

	it('allows a plain assertion in a test', async () => {
		const code = '/** Reads it. */\nexport function read(value: unknown): string {\n\treturn value as string\n}\n'

		expect(await ruleIds(code, TEST_FILE)).not.toContain('assertions/no-plain-assertion')
	})

	it('reports a chain as a double assertion only', async () => {
		const code = '/** Reads it. */\nexport function read(value: number): string {\n\treturn value as unknown as string\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).not.toContain('assertions/no-plain-assertion')
	})

	it('accepts a translated template', async () => {
		const code = '<script setup lang="ts">\nimport { t } from \'@nextcloud/l10n\'\n</script>\n\n'
			+ '<template>\n\t<p :title="t(\'honeycomb\', \'Pictures\')">\n\t\t{{ t(\'honeycomb\', \'No folder chosen\') }}\n\t</p>\n</template>\n'

		expect(await ruleIds(code, COMPONENT_FILE)).toEqual([])
	})

	it('lints a component\'s script with type information', async () => {
		const code = '<script setup lang="ts">\ndeclare function save(): Promise<void>\nsave()\n</script>\n'

		expect(await ruleIds(code, COMPONENT_FILE)).toContain('@typescript-eslint/no-floating-promises')
	})

	it.each([
		['text', '<p>No folder chosen</p>'],
		['an aria-label', '<button aria-label="Close" />'],
	])('forbids a bare string as %s in a template', async (_name, element) => {
		const code = `<template>\n\t${element}\n</template>\n`

		expect(await ruleIds(code, COMPONENT_FILE)).toContain('vue/no-bare-strings-in-template')
	})

	it.each([
		['t() with an app id other than honeycomb', 't(\'files\', \'Pictures\')'],
		['t() with a string the extractor cannot read', 't(\'honeycomb\', _label)'],
		['n() with a plural the extractor cannot read', 'n(\'honeycomb\', \'%n picture\', _label, 2)'],
		['a literal message in a toast', 'showError(\'Could not save\')'],
	])('forbids %s', async (_name, call) => {
		const code = 'import { n, t } from \'@nextcloud/l10n\'\n\n'
			+ 'declare function showError(message: string): void\n'
			+ `/** Shows it. */\nexport function show(_label: string): unknown {\n\treturn [${call}, n, t, showError]\n}\n`

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('no-restricted-syntax')
	})

	it('accepts a translated message in a toast', async () => {
		const code = 'import { n, t } from \'@nextcloud/l10n\'\n\n'
			+ 'declare function showError(message: string): void\n'
			+ '/** Shows it. */\nexport function show(count: number): void {\n'
			+ '\tshowError(t(\'honeycomb\', \'Could not save\'))\n'
			+ '\tshowError(n(\'honeycomb\', \'%n picture\', \'%n pictures\', count))\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toEqual([])
	})

	it.each([
		['its message', 'error.message'],
		['its message after a cast', '(error as Error).message'],
		['its stack', 'error.stack'],
		['its text', 'String(error)'],
		['it as JSON', 'JSON.stringify(error)'],
		['its toString()', 'error.toString()'],
		['it in a template string', '`${error}`'],
		['it in a concatenation', '\'Failed: \' + error'],
	])('forbids reading %s from a caught error', async (_name, expression) => {
		const code = 'declare function show(text: unknown): void\n'
			+ `/** Tries it. */\nexport function attempt(run: () => void): void {\n\ttry {\n\t\trun()\n\t} catch (error) {\n\t\tshow(${expression})\n\t}\n}\n`

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('honeycomb/no-raw-error-text')
	})

	it.each([
		['a .catch() handler', 'run().catch((reason: Error) => show(reason.message))'],
		['the rejection handler of .then()', 'run().then(() => undefined, (reason: Error) => show(reason.message))'],
		['a destructured message', 'run().catch(({ message }: Error) => show(message))'],
	])('forbids reading the text of a rejection in %s', async (_name, statement) => {
		const code = 'declare function show(text: unknown): void\ndeclare function run(): Promise<void>\n'
			+ `/** Tries it. */\nexport function attempt(): void {\n\tvoid ${statement}\n}\n`

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toContain('honeycomb/no-raw-error-text')
	})

	it('forbids reading the text of a caught error in a component', async () => {
		const code = '<script setup lang="ts">\ndeclare function show(text: unknown): void\n'
			+ 'try {\n\tshow(1)\n} catch (error) {\n\tshow((error as Error).message)\n}\n</script>\n'

		expect(await ruleIds(code, COMPONENT_FILE)).toContain('honeycomb/no-raw-error-text')
	})

	it('accepts logging, typing and rethrowing a caught error', async () => {
		const code = 'declare const logger: { error(message: string, context: object): void }\n'
			+ 'declare function show(text: string): void\ndeclare function textOf(error: unknown): string\n'
			+ '/** Tries it. */\nexport async function attempt(run: () => Promise<void>): Promise<void> {\n\ttry {\n\t\tawait run()\n\t} catch (error) {\n'
			+ '\t\tlogger.error(\'Could not run\', { error })\n\t\tif (error instanceof TypeError) {\n\t\t\tthrow error\n\t\t}\n\t\tshow(textOf(error))\n\t}\n'
			+ '\tawait run().catch((error: unknown) => logger.error(\'Could not run\', { error }))\n}\n'

		expect(await ruleIds(code, COMPONENT_HELPER_FILE)).toEqual([])
	})

	it('requires a doc comment on an exported function', async () => {
		const code = 'export function undocumented(): number {\n\treturn 1\n}\n'

		expect(await ruleIds(code, LOGIC_FILE)).toContain('jsdoc/require-jsdoc')
	})

	it.each([
		['a domain folder on one it does not list', 'src/trash/example.ts', '../move/move-flow.ts'],
		['a domain folder on the app shell', 'src/cull/example.ts', '../app/app-seams.ts'],
		['the shared folder on a domain folder', 'src/shared/example.ts', '../cull/cull-flow.ts'],
		['the logic layer on a domain folder', LOGIC_FILE, '../cull/cull-flow.ts'],
		['a component on the app shell', 'src/components/example.ts', '../app/app-seams.ts'],
		['the sidecars folder on the cull folder', 'src/sidecars/example.ts', '../cull/cull-seams.ts'],
	])('forbids %s', async (_name, file, specifier) => {
		const code = `import { a } from '${specifier}'\n\n/** Reads it. */\nexport const read = (): unknown => a\n`

		expect(await ruleIds(code, file)).toContain('no-restricted-imports')
	})

	it.each([
		['a domain folder on one it lists', 'src/move/example.ts', '../trash/delete-flow.ts'],
		['a domain folder on the shared folder', 'src/trash/example.ts', '../shared/toast.ts'],
		['a domain folder on itself', 'src/trash/example.ts', './trash-text.ts'],
		['the app shell on a domain folder', 'src/app/example.ts', '../trash/delete-flow.ts'],
		['the app shell on a component', 'src/app/example.ts', '../components/AppLayout.vue'],
		['a component on a layer', 'src/components/example.ts', '../logic/decision.ts'],
		['a component on another component', 'src/components/example.ts', './AppLayout.vue'],
		['the cull folder on the sidecars folder', 'src/cull/example.ts', '../sidecars/xmp-export-flow.ts'],
	])('accepts %s', async (_name, file, specifier) => {
		const code = `import { a } from '${specifier}'\n\n/** Reads it. */\nexport const read = (): unknown => a\n`

		expect(await ruleIds(code, file)).not.toContain('no-restricted-imports')
	})

	it('sets no-magic-string to error in a source file', async () => {
		const resolved = await eslint.calculateConfigForFile(resolve(SNIPPET_ROOT, LOGIC_FILE))

		expect(resolved?.rules?.['literals/no-magic-string']).toEqual([2])
	})

	it.each([
		['a literal path', 'readFileSync(\'src/components/X.vue\', \'utf8\')'],
		['a URL into src', 'readFileSync(new URL(\'../../src/components/X.vue\', import.meta.url), \'utf8\')'],
		['a template into lib', 'readFileSync(`../../lib/${name}.php`, \'utf8\')'],
		['a constant', 'readFileSync(PATH, \'utf8\')'],
		['an async read', 'fs.readFile(resolve(import.meta.dirname, \'../../src/a.ts\'))'],
	])('forbids a unit test reading source text through %s', async (_name, call) => {
		const code = `import { readFileSync } from 'node:fs'\n\ndeclare const fs: { readFile(path: string): unknown }\ndeclare const name: string\nconst PATH = 'src/components/X.vue'\nexport const text = [${call}]\n`

		expect(await ruleIds(code, UNIT_TEST_FILE)).toContain('tests/no-source-read')
	})

	it.each([
		['a fixture under tests', 'readFileSync(\'tests/fixtures/x.xmp\', \'utf8\')', UNIT_TEST_FILE],
		['a doc', 'readFileSync(new URL(\'../../docs/user/a.md\', import.meta.url), \'utf8\')', UNIT_TEST_FILE],
		['source in a conventions test', 'readFileSync(\'src/components/X.vue\', \'utf8\')', CONVENTIONS_TEST_FILE],
	])('allows %s', async (_name, call, file) => {
		const code = `import { readFileSync } from 'node:fs'\n\nexport const text = [${call}]\n`

		expect(await ruleIds(code, file)).not.toContain('tests/no-source-read')
	})

	// spec: APP-002.15
	it.each([
		'<button title="Move">x</button>',
		'<button :title="name" />',
		'<a title="Move">x</a>',
		'<input :title="name">',
		'<select title="Move" />',
		'<span role="tab" title="Move">x</span>',
		'<NcButton :title="name" />',
		'<NcActionButton title="Move" />',
		'<component :is="name ? `button` : `span`" :title="name" />',
	])('forbids a native title on a control: %s', async (control) => {
		expect(await ruleIds(componentWith(control), COMPONENT_FILE)).toContain('tooltips/no-native-title')
	})

	// spec: APP-002.15
	it.each([
		'<ModalPanel title="Move" />',
		'<ConfirmDialog :title="name" />',
		'<button v-bind="{ name }" />',
	])('accepts the title prop of an own component and a control without one: %s', async (control) => {
		expect(await ruleIds(componentWith(control), COMPONENT_FILE)).not.toContain('tooltips/no-native-title')
	})
})
