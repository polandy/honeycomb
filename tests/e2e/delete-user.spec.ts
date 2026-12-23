// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { request as httpRequest } from 'node:http'
import { deleteUser, occ, OPEN_REQUESTS, PORT } from './server.ts'

const HELD = '/status.php?held'
const BODY = 'a=1'

/** Whether the open request is this file's: the helper also waits for those of earlier specs. */
const isOwn = (open: string) => open.includes(HELD)

/** Sends a request whose body is missing, so it runs on the server until `release` sends the body. */
async function holdOnServer(): Promise<{ release: () => void, answered: Promise<unknown> }> {
	const held = httpRequest({ host: '127.0.0.1', port: PORT, path: HELD, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': BODY.length, Expect: '100-continue' } })
	const answered = once(held, 'response')
	// The server asks for the body, so the request has arrived and runs.
	const running = once(held, 'continue')
	held.flushHeaders()
	await running
	return { release: () => held.end(BODY), answered }
}

/** Adds a fresh user and returns its name. */
function addUser(): string {
	const username = `deleted-${randomUUID().slice(0, 8)}`
	occ(['user:add', '--password-from-env', username], { OC_PASS: `e2e-${randomUUID()}` })
	return username
}

// The page never sent the held request, as a request of an earlier spec's closed page (search-keys.spec.ts, 2026-12-20).
test('deletes the user only after a request held open on the server is answered, and names that request', async ({ page }) => {
	const username = addUser()
	await page.goto('/status.php')
	const { release, answered } = await holdOnServer()
	const events: string[] = []
	let waits = (): void => {}
	const waiting = new Promise<void>((resolve) => (waits = resolve))

	const deleted = deleteUser(username, page, (open) => {
		if (isOwn(open)) {
			events.push(`waits for ${open}`)
			waits()
		}
	}).then(() => events.push('deleted'))
	await Promise.race([waiting, deleted])
	release()
	await Promise.all([answered.then(() => events.push('answered')), deleted])

	expect(events).toEqual([`waits for POST ${HELD}`, 'answered', 'deleted'])
	// A case that times out in the wait shows in its report what it waited for.
	expect(test.info().annotations).toContainEqual({ type: OPEN_REQUESTS, description: `POST ${HELD}` })
	expect(occ(['user:list'])).not.toContain(username)
})

// A held route is never answered and never reaches the server, as the later search pages of search-keys.spec.ts.
test('deletes the user without waiting for a request a route holds or the page aborted', async ({ page }) => {
	const username = addUser()
	await page.goto('/status.php')
	await page.route(`**${HELD}*`, () => new Promise<void>(() => {}))
	const sent = (query: string) => page.waitForEvent('request', (request) => request.url().endsWith(`${HELD}=${query}`))
	const bothSent = Promise.all([sent('route'), sent('aborted')])
	const controller = await page.evaluateHandle((url) => {
		new Image().src = `${url}=route`
		const aborting = new AbortController()
		fetch(`${url}=aborted`, { signal: aborting.signal }).catch(() => {})
		return aborting
	}, HELD)
	await bothSent
	const aborted = page.waitForEvent('requestfailed')
	await controller.evaluate((aborting) => aborting.abort())
	await aborted
	const waits: string[] = []

	await deleteUser(username, page, (open) => waits.push(open))

	expect(waits.filter(isOwn)).toEqual([])
	expect(occ(['user:list'])).not.toContain(username)
})
