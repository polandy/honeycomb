<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Lint rules

The custom messages of `eslint.config.mjs` and `scripts/eslint-rules/`. Each message says what is
wrong, what to use instead and links here. `tests/js/conventions/lint-messages.test.ts` fails for a
message without its "use … instead" part or without an anchor in this file.

## wall-clock

Why: a test cannot fix `Date.now()`; code that reads the clock cannot be tested deterministically.

```ts
const stamp = Date.now() // bad
const stamp = clock.now() // good: the clock is a parameter
```

## randomness

Why: random values make a test unrepeatable.

```ts
const id = Math.random() // bad
const id = random() // good: the source is a parameter
```

## timing-waits

Why: a timer in a test waits on time, not on a state, and flakes.

```ts
setTimeout(done, 100) // bad
await vi.advanceTimersByTimeAsync(100) // good: fake timers, or wait on a visible state
```

## raw-html

Why: assigning HTML is an injection risk (conventions §4).

```ts
el.innerHTML = text // bad
el.textContent = text // good: build nodes, or bind in the template
```

## wait-for-timeout

Why: Playwright's `waitForTimeout` is a sleep.

```ts
await page.waitForTimeout(500) // bad
await expect(locator).toBeVisible() // good
```

## logic-purity

Why: logic modules stay pure and testable without DOM or network (ADR 0006).

```ts
import axios from 'axios' // bad, in src/logic/
// good: the component or store calls the API and passes the data to the logic function
```

## folder-imports

Why: each `src/` folder imports only the folders it lists (`03-coding-standards.md` §3.6).

```ts
import { x } from '../grid/x' // bad, from a folder that does not list grid
// good: move the shared code to src/shared or src/logic, or add the folder to FOLDER_IMPORTS
```

## translatable-strings

Why: the l10n extractor reads only literals (ADR 0007).

```ts
t(appId, `Hello ${name}`) // bad
t('honeycomb', 'Hello {name}', { name }) // good
```

## message-translated

Why: a toast or error message function must get a translated string.

```ts
showError('Failed') // bad
showError(t('honeycomb', 'Failed')) // good
```

## raw-error-text

Why: raw error text is not for users and may leak paths (conventions §3).

```ts
showError(error.message) // bad
logger.error('Move failed', { error }); showError(t('honeycomb', 'Move failed')) // good
```

## native-title

Why: the browser's own tooltip shows on mouse hover only, late and without the key, and doubles the
shared one (APP-002.15). `title` stays a prop of our own components, such as a dialog's heading.

```vue
<NcButton :title="t('honeycomb', 'Close')" /> <!-- bad -->
<NcButton v-bind="tip(t('honeycomb', 'Close'), 'Esc')" /> <!-- good -->
```

## double-assertion

Why: `x as unknown as Y` (or `as any as Y`, or any chain) switches the compiler off for `x`; a wrong
type then surfaces at runtime. Always an error.

```ts
const photo = JSON.parse(text) as unknown as Photo // bad
const photo = parsePhoto(JSON.parse(text)) // good: a type guard or parser checks the shape
```

Existing findings sit in `eslint-suppressions.json`, which may only shrink (see
[plain-assertion](#plain-assertion)).

## plain-assertion

Why: `x as Y` hides a wrong type from the compiler and from review. `as const` and tests are exempt.
A cast that stays needs its reason on the same line.

```ts
const input = event.target as HTMLInputElement // bad
const input = event.target instanceof HTMLInputElement ? event.target : null // good: narrowed
const input = event.target as HTMLInputElement // cast: the handler is bound to an input only
```

The existing findings are the baseline `eslint-suppressions.json` (ESLint bulk suppressions); the
baseline holds the lint green and may only shrink. `scripts/assertion-baseline.sh` fails when it
grows against `origin/main` (a `Baseline-Seed: <rule>` trailer on a branch commit seeds a new rule
once, see Module mocks). After removing a cast run `npx eslint --prune-suppressions`; never run
`--suppress-all` to hide a new finding.

## magic-string

Why: a string that is compared, switched on or repeated across files has no single owner; a typo
or a rename breaks it silently (conventions §2, "No magic strings or numbers").
`scripts/eslint-rules/no-magic-string.mjs` reports an error in `src/` on a string literal that is compared
with `===`, `!==`, `==`, `!=` or used as a `case` label, or whose value (three characters or more)
appears in another file under `src/`. The fix is a named exported `UPPER_SNAKE_CASE` constant in
the module that owns the concept, never a `constants` grab-bag.

```ts
if (flag === 'pick') { } // bad
export const PICK = 'pick' // good: in the module that owns flags
if (flag === PICK) { }
```

Not reported: tests, the arguments of `t()` and `n()`, import paths, object keys (also `obj['key']`
and `'key' in obj`), literal types, directives, an empty string, a `typeof` check, and a constant
definition itself (a `const` that is exported, named `UPPER_SNAKE_CASE` or ends in `as const`). A
definition still counts, so the same value elsewhere is reported. Vue templates are not read, so
CSS class names there stay. The existing findings sit in `eslint-suppressions.json` (seeded once
with a `Baseline-Seed: literals/no-magic-string` trailer) and may only shrink; `npx eslint` prints
no warning, because every rule is an error or off. `vue/no-boolean-default` is off: a prop that is
on by default is the API here.

## module-mocks

Why: `vi.mock` and `vi.doMock` couple a test to an import path and let it pass against code that no
longer exists. In `tests/` both are errors; inject the dependency and pass a fake, as
`tests/js/cull-flow.flag-sync.test.ts` does with `cullWith`.

```ts
vi.mock('../../src/api/files.ts', () => ({ list: vi.fn() })) // bad
const cull = cullWith({ list: async () => ENTRIES }) // good: the dependency is a parameter
```

The existing calls sit in `eslint-suppressions.json` (ESLint bulk suppressions, rule
`no-restricted-syntax`), which may only shrink; `scripts/assertion-baseline.sh` fails when it grows
against `origin/main`, except for a rule named by a `Baseline-Seed: <rule>` trailer on a branch
commit (the PR that adds the rule seeds its existing findings once). After removing a mock run
`npx eslint --prune-suppressions`; never run `--suppress-all` to hide a new one.

## source-text-reads

Why: a unit test that reads `src/` or `lib/` text (`readFileSync('src/components/X.vue')`, then a
regex on the `<style>` block) passes whether the fix works or not. In `tests/js/**` outside
`tests/js/conventions/` an fs read (`readFileSync`, `readFile`, `createReadStream`) of a path under
`src/` or `lib/` is an error, also through a constant, `new URL(…, import.meta.url)` or `resolve()`.
Assert classes, attributes and emitted events in Vitest; prove visual behaviour (colours,
specificity, overlap) in a real-render e2e. Convention tests in `tests/js/conventions/` may read
source, and a test may read a fixture under `tests/`.

```ts
expect(readFileSync('src/components/X.vue', 'utf8')).toMatch(/color: red/) // bad
expect(wrapper.find('.x').classes()).toContain('is-active') // good
```

The existing reads sit in `eslint-suppressions.json` (rule `tests/no-source-read`) and may only
shrink.
