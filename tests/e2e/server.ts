// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Request } from '@playwright/test'

import { test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'

const DEFAULT_PORT = 8180

/** The port of the e2e Nextcloud on localhost. */
export const PORT = Number(process.env.HONEYCOMB_E2E_PORT ?? DEFAULT_PORT)

/** The stub Immich inside the container listens on the run's port plus this offset (`scripts/e2e-names.sh`). */
const STUB_PORT_OFFSET = 10000

/** The URL the e2e connections file gives the stub Immich. */
export const STUB_URL = `http://127.0.0.1:${PORT + STUB_PORT_OFFSET}`

/** Where a run leaves its Playwright output; the default port keeps `test-results/` for CI. */
export const RESULTS_DIR = PORT === DEFAULT_PORT ? 'test-results' : `test-results-${PORT}`

/** The container `scripts/e2e-server.sh` names after the port. */
const CONTAINER = `honeycomb-e2e-${PORT}`

/** Runs `occ` in the e2e container as the web server user and returns its output; a failure names the exit code, stdout and stderr. */
export function occ(args: string[], env: Record<string, string> = {}): string {
	const envArgs = Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`])
	const result = spawnSync('docker', ['exec', ...envArgs, '-u', 'www-data', CONTAINER, 'php', 'occ', ...args], { encoding: 'utf8' })
	if (result.status !== 0) {
		throw new Error(`occ ${args.join(' ')} exited with ${result.status ?? result.signal}\nstdout: ${result.stdout}\nstderr: ${result.stderr}${result.error ? `\nerror: ${result.error.message}` : ''}`)
	}
	return result.stdout
}

/** Drops the page's open requests, so no request still writes to the SQLite database when `occ` deletes the user (SQLSTATE 5, database is locked). */
export async function leavePage(page: Page): Promise<void> {
	await page.goto('about:blank')
}

/** Runs a shell script in the e2e container as the web server user; a failure names the exit code and stderr. */
export function containerShell(script: string): void {
	const result = spawnSync('docker', ['exec', '-u', 'www-data', CONTAINER, 'sh', '-c', script], { encoding: 'utf8' })
	if (result.status !== 0) {
		throw new Error(`shell script exited with ${result.status ?? result.signal}\nstderr: ${result.stderr}${result.error ? `\nerror: ${result.error.message}` : ''}`)
	}
}

/** The container's output so far: the Nextcloud log (`log_type` `errorlog`) and Apache's request lines. */
export function serverLog(): string {
	const result = spawnSync('docker', ['logs', CONTAINER], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
	if (result.status !== 0) {
		throw new Error(`docker logs exited with ${result.status ?? result.signal}\nstderr: ${result.stderr}`)
	}
	return result.stdout + result.stderr
}

/** How many preview files core has stored for each of the files, by the folder of its file id. */
export function previewFiles(fileIds: number[]): number {
	const paths = fileIds.flatMap((id) => ['-o', '-path', `*/preview/*/${id}/*`]).slice(1)
	const found = execFileSync('docker', ['exec', CONTAINER, 'sh', '-c', 'find /var/www/html/data/appdata_*/preview -type f \\( "$@" \\)', 'sh', ...paths], { encoding: 'utf8' })
	return found.split('\n').filter((line) => line !== '').length
}

/** Runs PHP code inside the e2e Nextcloud, after its bootstrap, with `args` in `$argv` from 1. */
function nextcloudPhp(code: string, args: string[]): void {
	execFileSync('docker', ['exec', '-u', 'www-data', CONTAINER, 'php', '-r', `require "lib/base.php"; ${code}`, '--', ...args], { encoding: 'utf8' })
}

/** Runs one SQL statement with `*PREFIX*` tables on the e2e Nextcloud's database, as an older release left its rows. */
export function sql(statement: string, params: (number | string)[] = []): void {
	nextcloudPhp('\\OCP\\Server::get(\\OCP\\IDBConnection::class)->executeStatement($argv[1], json_decode($argv[2]));', [statement, JSON.stringify(params)])
}

/** Logs `user` in through the login form. */
export async function logIn(page: Page, user: { username: string, password: string }): Promise<void> {
	await page.goto('/index.php/login')
	await page.getByLabel('Account name or email').fill(user.username)
	await page.getByLabel('Password', { exact: true }).fill(user.password)
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await page.waitForURL(/\/apps\//)
}

/** The annotation type under which a drain names the requests it waits for. */
export const OPEN_REQUESTS = 'open requests'

/** A request as `GET /path?query (resourceType)`. */
function describeRequest(request: Request): string {
	const url = new URL(request.url())
	return `${request.method()} ${url.pathname}${url.search} (${request.resourceType()})`
}

/** Tracks the page's requests; the returned function names the open ones under `OPEN_REQUESTS`, blocks new ones and resolves once every sent one of the current document is answered. */
export function trackRequests(page: Page): () => Promise<void> {
	const open = new Set<Request>()
	let navigation: Request | undefined
	let drained = (): void => {}
	const settle = (request: Request): void => {
		open.delete(request)
		if (open.size === 0) {
			drained()
		}
	}
	page.on('request', (request) => {
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
			navigation = request
		}
		open.add(request)
	})
	page.on('requestfinished', settle)
	page.on('requestfailed', settle)
	// Chromium never settles a request of the document the page left, so a new document drops them, as Playwright's networkidle does.
	page.on('framenavigated', (frame) => {
		if (frame !== page.mainFrame() || navigation === undefined) {
			return
		}
		const kept = navigation
		navigation = undefined
		for (const request of [...open]) {
			if (request !== kept) {
				settle(request)
			}
		}
	})
	return async () => {
		if (open.size > 0) {
			test.info().annotations.push({ type: OPEN_REQUESTS, description: [...open].map(describeRequest).join(', ') })
		}
		await page.route('**', (route) => route.abort())
		if (open.size > 0) {
			await new Promise<void>((resolve) => {
				drained = resolve
			})
		}
	}
}
