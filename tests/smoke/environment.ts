// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where a smoke run leaves its Playwright output. */
export const SMOKE_RESULTS_DIR = 'test-results-smoke'

/** Where the login setup leaves the session for the cases. */
export const SMOKE_STATE = `${SMOKE_RESULTS_DIR}/state.json`

/** The environment variable that names a setting of the smoke run. */
const NAMES = { url: 'HONEYCOMB_SMOKE_URL', user: 'HONEYCOMB_SMOKE_USER', password: 'HONEYCOMB_SMOKE_PASSWORD' } as const

/** The Nextcloud to test and the account to read it as, from the environment; names every missing variable. */
export function smokeTarget(env: NodeJS.ProcessEnv = process.env): { url: string, user: string, password: string } {
	const missing = Object.values(NAMES).filter((name) => (env[name] ?? '') === '')
	if (missing.length > 0) {
		throw new Error(`Set ${missing.join(', ')} to run the smoke suite (docs/user/admin/smoke-test.md)`)
	}
	return { url: env[NAMES.url]!.replace(/\/+$/, ''), user: env[NAMES.user]!, password: env[NAMES.password]! }
}
