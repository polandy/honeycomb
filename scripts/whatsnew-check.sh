#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Rules R1 to R5 for whatsnew.md (spec APP-007); --base <ref> adds R5, the freeze of released sections.
set -uo pipefail

base=
if [ $# -eq 2 ] && [ "$1" = --base ]; then
  base=$2
elif [ $# -ne 0 ]; then
  echo "usage: scripts/whatsnew-check.sh [--base <ref>] (skill whatsnew)" >&2
  exit 2
fi

parser="$(cd "$(dirname "$0")/.." && pwd)/src/whatsnew/whatsnew.ts"
root=${WHATSNEW_ROOT:-$(dirname "$parser")/../..}
cd "$root" || exit 1

WHATSNEW_PARSER=$parser WHATSNEW_BASE=$base node --experimental-strip-types --input-type=module -e '
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const { parseWhatsNew, compareVersions } = await import(pathToFileURL(process.env.WHATSNEW_PARSER).href)
const MAX_SECTIONS = 20
const MANIFEST = ".release-please-manifest.json"
let failed = false
const fail = (rule, message) => {
  console.log(`${rule} whatsnew.md: ${message} (skill whatsnew: /whatsnew feature or release)`)
  failed = true
}

let version = "?"
let rule = "R1"
try {
  version = JSON.parse(readFileSync(MANIFEST, "utf8"))["."]
  const changelog = readFileSync("CHANGELOG.md", "utf8")
  const releases = new Map(changelog.split(/^## /m).slice(1).map((part) => [/^\[?(\d+\.\d+\.\d+)/.exec(part)?.[1], part]))
  const { since, sections } = parseWhatsNew(readFileSync("whatsnew.md", "utf8"))
  const above = (other) => compareVersions(other, version) > 0

  if (sections.length > MAX_SECTIONS) fail("R1", `at ${version}: ${sections.length} sections, ${MAX_SECTIONS} at most: delete the oldest`)
  sections.slice(1).forEach((section, i) => {
    if (compareVersions(sections[i].version, section.version) <= 0) fail("R2", `${section.version} stands below ${sections[i].version}: newest first, each once`)
  })
  const pending = sections.filter((section) => above(section.version)).map((section) => section.version)
  if (pending.length > 1) fail("R2", `${pending.join(" and ")} are both above the released ${version}: one pending section`)
  for (const section of sections) {
    if (!above(section.version) && !releases.has(section.version)) fail("R3", `${section.version} is no version of CHANGELOG.md`)
  }
  if (compareVersions(version, since) >= 0 && /^### Features$/m.test(releases.get(version) ?? "") && !sections.some((section) => section.version === version)) {
    fail("R4", `the release ${version} has Features but no section "## ${version}" (points, or "nothing visible: <reason>")`)
  }

  const base = process.env.WHATSNEW_BASE
  if (base) {
    rule = "R5"
    const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    const from = git("merge-base", base, "HEAD").trim()
    const has = (path) => git("ls-tree", "--name-only", from, "--", path).trim() !== ""
    if (has("whatsnew.md") && has(MANIFEST)) {
      const released = JSON.parse(git("show", `${from}:${MANIFEST}`))["."]
      const frozen = (source) => source.replaceAll("\r", "").split(/^## /m).slice(1)
        .map((part) => part.split("\n").map((line) => line.trimEnd()).filter((line) => line !== ""))
        .filter(([heading]) => compareVersions(heading, released) <= 0)
        .map((lines) => ({ version: lines[0], text: lines.join("\n") }))
      const before = frozen(git("show", `${from}:whatsnew.md`))
      const after = frozen(readFileSync("whatsnew.md", "utf8"))
      const at = after.findIndex((section, i) => section.text !== before[i]?.text)
      if (at >= 0) fail("R5", `the released section ${(before[at] ?? after[at]).version} was changed or added, or a newer one removed: released text is frozen, a correction is a new point`)
      else if (before.length > 0 && after.length === 0) fail("R5", `every released section is gone, ${before[0].version} first: only the oldest may be deleted`)
    }
  }
} catch (error) {
  fail(rule, `at ${version}: ${error.stderr?.trim() || error.message}`)
}
process.exit(failed ? 1 : 0)
'
