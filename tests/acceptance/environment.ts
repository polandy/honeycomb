// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { smokeTarget } from '../smoke/environment.ts'

/** Where an acceptance run leaves its Playwright output. */
export const ACCEPTANCE_RESULTS_DIR = 'test-results-acceptance'

/** Where the login setup leaves the session for the cases. */
export const ACCEPTANCE_STATE = `${ACCEPTANCE_RESULTS_DIR}/state.json`

/** The environment variables that name the folders of the run. */
export const FOLDER_VARIABLE = 'HONEYCOMB_ACCEPTANCE_FOLDER'
export const LARGE_FOLDER_VARIABLE = 'HONEYCOMB_ACCEPTANCE_LARGE_FOLDER'

/** The Nextcloud and account of the smoke run, the same variables (docs/user/admin/smoke-test.md). */
export function acceptanceTarget(env: NodeJS.ProcessEnv = process.env): ReturnType<typeof smokeTarget> {
	return smokeTarget(env)
}

/** The folder path the run works in, from the environment, without surrounding slashes; names the variable when unset. */
export function acceptanceFolder(env: NodeJS.ProcessEnv = process.env): string {
	const folder = (env[FOLDER_VARIABLE] ?? '').replace(/^\/+|\/+$/g, '')
	if (folder === '') {
		throw new Error(`Set ${FOLDER_VARIABLE} to the folder to walk through (docs/dev/release-acceptance.md)`)
	}
	return folder
}

/** The very large folder of the cap check, or `null` when the run has none. */
export function largeFolder(env: NodeJS.ProcessEnv = process.env): string | null {
	const folder = (env[LARGE_FOLDER_VARIABLE] ?? '').replace(/^\/+|\/+$/g, '')
	return folder === '' ? null : folder
}
