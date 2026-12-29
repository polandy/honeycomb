// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { test } from '@playwright/test'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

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

/** Waits in the container on the journal of Apache's requests. */
const OPEN_REQUESTS_SCRIPT = '/var/www/html/custom_apps/honeycomb/tests/e2e/nextcloud/apache/open-requests.sh'

/** Runs `occ` in the e2e container as the web server user once `requestsAnswered` and returns its output; a failure names the exit code, stdout and stderr. */
export async function occ(args: string[], env: Record<string, string> = {}, onOpen?: (request: string) => void): Promise<string> {
	// SQLite refuses occ while a request still writes (SQLSTATE 5, database is locked).
	await requestsAnswered(undefined, onOpen)
	const envArgs = Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`])
	const result = spawnSync('docker', ['exec', ...envArgs, '-u', 'www-data', CONTAINER, 'php', 'occ', ...args], { encoding: 'utf8' })
	if (result.status !== 0) {
		throw new Error(`occ ${args.join(' ')} exited with ${result.status ?? result.signal}\nstdout: ${result.stdout}\nstderr: ${result.stderr}${result.error ? `\nerror: ${result.error.message}` : ''}`)
	}
	return result.stdout
}

/** Runs honeycomb's timed background job `name` once now, as a cron run would. */
export async function runBackgroundJob(name: string): Promise<void> {
	const jobs = JSON.parse(await occ(['background-job:list', `--class=OCA\\Honeycomb\\BackgroundJob\\${name}`, '--output=json'])) as { id: number }[]
	if (jobs.length !== 1) {
		throw new Error(`expected one background job ${name}, found ${jobs.length}`)
	}
	await occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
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

/** Gives the users a spec file creates an empty home, without the 63 MB of sample files Nextcloud copies at the first login; those take seconds and are scanned too. */
export function withoutSampleFiles(): void {
	test.beforeAll(async () => {
		await occ(['config:system:set', 'skeletondirectory', '--value='])
	})
	test.afterAll(async () => {
		await occ(['config:system:delete', 'skeletondirectory'])
	})
}

/** Logs `user` in through the login form, which opens Nextcloud's default app or the page at the path `landing`. */
export async function logIn(page: Page, user: { username: string, password: string }, landing?: string): Promise<void> {
	await page.goto(landing === undefined ? '/index.php/login' : `/index.php/login?redirect_url=${encodeURIComponent(landing)}`)
	await page.getByLabel('Account name or email').fill(user.username)
	await page.getByLabel('Password', { exact: true }).fill(user.password)
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await page.waitForURL(/\/apps\//)
}

/** The annotation type that names a request `requestsAnswered` waits for. */
export const OPEN_REQUESTS = 'open requests'

/** Waits until the server has answered every request sent so far, also one of a closed page; with `page`, that page first sends nothing more and is left. Each request still open is annotated and given to `onOpen`. */
export async function requestsAnswered(page?: Page, onOpen: (request: string) => void = () => {}): Promise<void> {
	if (page !== undefined) {
		await page.route('**', (route) => route.abort())
		// Leaving drops a request a route holds, which never reaches the server; one that did reach it runs on there.
		await page.goto('about:blank')
	}
	const marker = `answered=${randomUUID()}`
	await fetch(`http://127.0.0.1:${PORT}/robots.txt?${marker}`)
	const child = spawn('docker', ['exec', CONTAINER, 'bash', OPEN_REQUESTS_SCRIPT, marker])
	let stderr = ''
	child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
	createInterface({ input: child.stdout }).on('line', (request) => {
		test.info().annotations.push({ type: OPEN_REQUESTS, description: request })
		onOpen(request)
	})
	const [status, signal] = await once(child, 'close') as [number | null, string | null]
	if (status !== 0) {
		throw new Error(`the wait for the open requests exited with ${status ?? signal}\nstderr: ${stderr}`)
	}
}

/** Adds the user with its password. */
export async function addUser(user: { username: string, password: string }, onOpen?: (request: string) => void): Promise<void> {
	await occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password }, onOpen)
}

/** Deletes the user; `page`, if given, is stopped and left before the wait for the open requests. */
export async function deleteUser(username: string, page?: Page, onOpen?: (request: string) => void): Promise<void> {
	await requestsAnswered(page, onOpen)
	await occ(['user:delete', username])
}
