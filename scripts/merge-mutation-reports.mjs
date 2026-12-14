// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Merges the StrykerJS JSON reports of disjoint shards into one and prints its score (ADR 0078).
// Usage: node merge-mutation-reports.mjs <out.json> <shard.json>...
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const [out, ...inputs] = process.argv.slice(2)
if (!out || inputs.length === 0) {
	process.stderr.write('usage: merge-mutation-reports.mjs <out.json> <shard.json>...\n')
	process.exit(2)
}

const DETECTED = ['Killed', 'Timeout']
const UNDETECTED = ['Survived', 'NoCoverage']
const files = {}
let merged = null
for (const input of inputs) {
	const report = JSON.parse(readFileSync(input, 'utf8'))
	merged ??= { ...report, files }
	for (const [name, file] of Object.entries(report.files)) {
		if (name in files) {
			process.stderr.write(`${name} is in more than one shard report\n`)
			process.exit(1)
		}
		files[name] = file
	}
}

const statuses = Object.values(files).flatMap((file) => file.mutants.map((mutant) => mutant.status))
const count = (wanted) => statuses.filter((status) => wanted.includes(status)).length
const detected = count(DETECTED)
const valid = detected + count(UNDETECTED)
writeFileSync(out, JSON.stringify(merged))
process.stdout.write(`Mutation score: ${valid === 0 ? '100.00' : ((100 * detected) / valid).toFixed(2)} % (${detected} of ${valid} mutants detected, ${count(['Ignored'])} ignored)\n`)
