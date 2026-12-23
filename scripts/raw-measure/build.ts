// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Bundles the measuring page into one HTML file; run by build.sh.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { build } from 'vite'

const PLACEHOLDER = '/* script */'
const source = import.meta.dirname
const target = resolve(source, '../../build/raw-measure')

const result = await build({
	configFile: false,
	root: source,
	logLevel: 'warn',
	build: { write: false, rollupOptions: { input: join(source, 'page.ts') } },
})
// Emscripten's loader names a libraw.wasm beside itself, which the page never asks for: worker.ts brings the module.
const [chunk, ...rest] = [result].flat().flatMap((built) => ('output' in built ? built.output : [])).filter(({ fileName }) => !fileName.endsWith('.wasm'))
if (chunk?.type !== 'chunk' || rest.length > 0) {
	throw new Error('the page is not one script; everything it needs must be inlined')
}
const html = readFileSync(join(source, 'index.html'), 'utf8')
if (!html.includes(PLACEHOLDER)) {
	throw new Error(`index.html has no ${PLACEHOLDER}`)
}
mkdirSync(target, { recursive: true })
const file = join(target, 'raw-measure.html')
// A function, so `$` in the script stays; an escaped slash keeps the script from closing its element.
writeFileSync(file, html.replace(PLACEHOLDER, () => chunk.code.replaceAll('</script', String.raw`<\/script`)))
process.stdout.write(`${file}\n`)
