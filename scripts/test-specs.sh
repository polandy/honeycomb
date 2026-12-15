#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/specs.sh: a spec, a test file and TODO.md in, pass or fail out.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# spec <status> <criterion heading suffixes…>: writes GRID-001 with one criterion per argument.
spec() {
  local status=$1 n=0 suffix
  shift
  mkdir -p "$work/case/docs/dev/specs/grid"
  {
    printf '# GRID-001 – Grid\n\n- Status: %s\n- Area: grid\n- Origin: plan.md\n- Depends on: –\n\n' "$status"
    for suffix in "$@"; do n=$((n + 1)); printf '### GRID-001.%d – Rule%s\n\n' "$n" "$suffix"; done
  } >"$work/case/docs/dev/specs/grid/GRID-001-grid.md"
  index '[GRID-001](grid/GRID-001-grid.md)'
}
# index <cell>: writes the README.md index with one row holding the given links.
index() { printf '| Area | Specs |\n|---|---|\n| `grid/` | %s |\n' "$*" >"$work/case/docs/dev/specs/README.md"; }
# markers <marker lines…>: each above its own test that asserts.
markers() {
  mkdir -p "$work/case/tests"
  local marker
  for marker in "$@"; do printf "%s\nit('rule', () => {\n\texpect(1).toBe(1)\n})\n" "$marker"; done >"$work/case/tests/grid.test.ts"
}
# source <file under tests/> <lines…>: writes a test file verbatim.
source_file() {
  mkdir -p "$(dirname "$work/case/tests/$1")"
  printf '%s\n' "${@:2}" >"$work/case/tests/$1"
}
allowed() { printf '%s\n' "$@" >"$work/case/docs/dev/specs/markers-allowed.txt"; }
todo() { printf '%s\n' "$@" >"$work/case/TODO.md"; }

failed=0
expect() {
  local name=$1 want=$2 got
  if (cd "$work/case" && "$OLDPWD/specs.sh") >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
  rm -rf "$work/case"
}

spec implemented '' ''; markers '// spec: GRID-001.1' '	// spec: GRID-001.2'; todo; expect covered pass
spec implemented '' ''; markers '// spec: GRID-001.1, GRID-001.2'; todo; expect comma-list pass
spec implemented '' ''; markers '// spec: GRID-001.1'; todo; expect untested-criterion fail
spec implemented '' ' (gap)'; markers '// spec: GRID-001.1'; todo '- [ ] GRID-001.2 is untested'; expect gap-in-todo pass
spec implemented '' ' (gap)'; markers '// spec: GRID-001.1'; todo '- [ ] GRID-001.20'; expect gap-not-in-todo fail
spec implemented '' ' (removed)'; markers '// spec: GRID-001.1'; todo; expect removed-untested pass
spec implemented '' ' (removed)'; markers '// spec: GRID-001.1, GRID-001.2'; todo; expect marker-on-removed fail
spec implemented ''; markers '// spec: GRID-001.1' '// spec: GRID-001.9'; todo; expect unknown-criterion fail
spec accepted ''; markers; todo; expect accepted-untested pass
spec draft ''; markers '// spec: GRID-001.1'; todo; expect marker-on-draft fail
spec finished ''; markers '// spec: GRID-001.1'; todo; expect bad-status fail
spec implemented '' ''; markers '// spec: GRID-001.1' '# spec: GRID-001.2'; todo; expect hash-marker pass
spec implemented ''; markers '// spec: GRID-001.1'; todo
printf '# GRID-001 – Twin\n\n- Status: accepted\n- Area: a\n- Origin: o\n- Depends on: –\n' \
  >"$work/case/docs/dev/specs/grid/GRID-001-twin.md"
expect duplicate-id fail
spec implemented ''; markers '// spec: GRID-001.1'; todo
sed -i 's/^### GRID-001.1 – /### GRID-1 /' "$work/case/docs/dev/specs/grid/GRID-001-grid.md"
expect bad-heading fail
spec implemented ''; markers '// spec: GRID-001.1'; todo
sed -i '/^- Origin/d' "$work/case/docs/dev/specs/grid/GRID-001-grid.md"
expect missing-field fail

# A marker counts only inside or directly above a test that runs and asserts.
ok_test="it('rule', () => { expect(1).toBe(1) })"
spec implemented ''; todo; source_file a.test.ts "describe('grid', () => {" "	it('rule', () => {" '		// spec: GRID-001.1' '		expect(1).toBe(1)' '	})' '})'; expect ts-inside pass
spec implemented '' ''; todo; source_file a.test.ts '// spec: GRID-001.1' '// spec: GRID-001.2' '' "$ok_test"; expect ts-several-markers pass
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it.skip('rule', () => { expect(1).toBe(1) })"; expect ts-skipped fail
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it.todo('rule')"; expect ts-todo fail
spec implemented ''; todo; source_file a.test.ts "describe.skip('grid', () => {" '	// spec: GRID-001.1' "	$ok_test" '})'; expect ts-in-skipped-describe fail
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it('rule', () => { render() })"; expect ts-no-expect fail
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it('rule', () => { const s = 'expect(1)' })"; expect ts-expect-in-string fail
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "describe('grid', () => {" "	$ok_test" '})'; expect ts-above-describe fail
spec implemented ''; todo; source_file a.test.ts 'function helper() {' '	// spec: GRID-001.1' '	expect(1).toBe(1)' '}' "$ok_test"; expect ts-in-helper fail
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it('rule (a)', () => { expect(/\(/.test('(')).toBe(true) })" "it('other', () => { render() })"; expect ts-regex-paren pass
spec implemented ''; todo; source_file e2e/a.spec.ts '// spec: GRID-001.1' "test('rule', async ({ page }) => {" '	await expect(page).toHaveURL(/grid/)' '})'; expect playwright-test pass
spec implemented ''; todo; source_file e2e/a.spec.ts '// spec: GRID-001.1' "test.fixme('rule', async ({ page }) => { await expect(page).toHaveURL(/grid/) })"; expect playwright-fixme fail
spec implemented ''; todo; source_file e2e/a.spec.ts "test.describe('grid', () => {" '	// spec: GRID-001.1' "	test('rule', async ({ page }) => {" "		test.skip(true, 'not on WebKit')" '		await expect(page).toHaveURL(/grid/)' '	})' '})'; expect playwright-runtime-skip-call pass
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' '	public function testRule(): void {' '		$this->assertSame(1, 1);' '	}' '}'; expect php-test pass
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' "	#[DataProvider('cases')]" '	#[Test]' '	public function rule(int $n): void {' '		$this->expectException(Error::class);' '	}' '}'; expect php-attribute-test pass
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	public function testRule(): void {' '		// spec: GRID-001.1' '		self::assertTrue(true);' '	}' '}'; expect php-inside pass
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' '	public function testRule(): void {' "		\$this->markTestSkipped('later');" '		$this->assertSame(1, 1);' '	}' '}'; expect php-skipped fail
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' '	public function testRule(): void {' "		\$this->markTestIncomplete('later');" '	}' '}'; expect php-incomplete fail
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' '	public function testRule(): void {' '		$x = "assertSame(1)";' '	}' '}'; expect php-no-assert fail
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	// spec: GRID-001.1' '	public static function cases(): array {' '		return [[1]];' '	}' '	public function testRule(): void {' '		$this->assertSame(1, 1);' '	}' '}'; expect php-data-provider fail
spec implemented ''; todo; source_file php/GridTest.php '<?php' 'class GridTest extends TestCase {' '	public function testRule(): void {' "		\$xmp = <<<'XMP'" '			} { ( assertSame(' '			XMP;' '		$this->assertSame(1, 1);' '	}' '	// spec: GRID-001.1' '	private function helper(): void {' '	}' '}'; expect php-heredoc-then-helper fail
# The allow-list holds today's violations and may only shrink.
spec implemented ''; todo; source_file a.test.ts '// spec: GRID-001.1' "it.skip('rule', () => { expect(1).toBe(1) })"; allowed 'tests/a.test.ts: GRID-001.1'; expect allowed-violation pass
spec implemented ''; todo; markers '// spec: GRID-001.1'; allowed 'tests/a.test.ts: GRID-001.1'; expect stale-allow-entry fail
spec implemented ''; markers '// spec: GRID-001.1'; todo; index 'none'
expect spec-missing-from-index fail
spec implemented ''; markers '// spec: GRID-001.1'; todo
index '[GRID-001](grid/GRID-001-grid.md), [GRID-002](grid/GRID-002-gone.md)'
expect index-names-missing-file fail
spec implemented ''; markers '// spec: GRID-001.1'; todo; rm "$work/case/docs/dev/specs/README.md"
expect index-file-missing fail

# Timing guard: the scan is one pass per stage; a per-criterion loop would blow this on the real tree.
for n in $(seq 1 60); do
	mkdir -p "$work/case/docs/dev/specs/area$n"
done
spec implemented ''; markers '// spec: GRID-001.1'; todo
for n in $(seq 2 40); do
	sed "s/GRID-001/AREA-$(printf %03d "$n")/g" "$work/case/docs/dev/specs/grid/GRID-001-grid.md" >"$work/case/docs/dev/specs/area$n/AREA-$(printf %03d "$n")-a.md"
	printf '| `a%d/` | [AREA-%03d](area%d/AREA-%03d-a.md) |\n' "$n" "$n" "$n" "$n" >>"$work/case/docs/dev/specs/README.md"
	printf '// spec: AREA-%03d.1\nit("r", () => { expect(1).toBe(1) })\n' "$n" >>"$work/case/tests/grid.test.ts"
done
start=$SECONDS
(cd "$work/case" && "$OLDPWD/specs.sh") >/dev/null 2>&1
if [ $((SECONDS - start)) -gt 10 ]; then
	echo "FAIL timing: specs.sh took $((SECONDS - start)) s on the fixture tree, limit 10 s"
	failed=1
fi

exit $failed
