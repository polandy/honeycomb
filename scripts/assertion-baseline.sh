#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when eslint-suppressions.json grows against the base branch: the type-assertion and module-mock baseline may only shrink (docs/dev/lint-rules.md#plain-assertion, #module-mocks).
# A rule named by a "Baseline-Seed: <rule>" trailer on a branch commit may enter once, with its existing findings.
# BASELINE, BASE_FILE (a file; default: the base ref's copy) and BASELINE_SEEDS (space-separated rules) are the test seams.
set -uo pipefail

BASELINE=${BASELINE:-eslint-suppressions.json}
base=${BASE_FILE:-}
if [ -z "$base" ]; then
  base=$(mktemp)
  trap 'rm -f "$base"' EXIT
  if ! git show "${BASE_REF:-origin/main}:eslint-suppressions.json" >"$base" 2>/dev/null; then
    echo "no baseline on ${BASE_REF:-origin/main} yet; nothing to compare"
    exit 0
  fi
fi

seeds=${BASELINE_SEEDS-$(git log --format=%B "${BASE_REF:-origin/main}..HEAD" 2>/dev/null | sed -n 's/^Baseline-Seed: *//p' | tr '\n' ' ')}

node --input-type=module -e '
const seeded = new Set(process.argv[3].split(/\s+/).filter(Boolean))
import { readFileSync } from "node:fs"
const [base, now] = process.argv.slice(1, 3).map((path) => JSON.parse(readFileSync(path, "utf8")))
const grown = []
for (const [file, rules] of Object.entries(now)) {
	for (const [rule, { count }] of Object.entries(rules)) {
		const before = base[file]?.[rule]?.count ?? 0
		if (count > before && !seeded.has(rule)) {
			grown.push(`${file}: ${rule} ${before} -> ${count}`)
		}
	}
}
for (const line of grown) {
	const advice = line.includes("no-restricted-syntax")
		? "Inject the dependency and pass a fake instead of a new vi.mock (docs/dev/lint-rules.md#module-mocks)"
		: "Fix the cast or give it a same-line \"// cast: <reason>\" instead of baselining it"
	console.log(`${line}; the baseline may only shrink. ${advice}`)
}
process.exit(grown.length ? 1 : 0)
' "$base" "$BASELINE" "$seeds"
