// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../../../src/logic/server-hash-runs.ts'

import { describe, expect, it } from 'vitest'
import { isServerHashRun, runsGoOn } from '../../../src/logic/server-hash-runs.ts'

const run = (status: ServerHashRun['status']): ServerHashRun => ({ path: '/Photos', status, found: 0, hashed: 0, failed: 0, listed: false, reason: null, failedPaths: [], updatedAt: 0 })

describe('runsGoOn', () => {
	// spec: SERIES-011.14
	it('goes on while a run waits or runs', () => {
		expect(runsGoOn([run('done'), run('pending')])).toBe(true)
		expect(runsGoOn([run('running')])).toBe(true)
		expect(runsGoOn([run('done'), run('failed')])).toBe(false)
		expect(runsGoOn([])).toBe(false)
	})
})

describe('isServerHashRun', () => {
	it('takes a run as the server sends it, a reason too', () => {
		expect(isServerHashRun(run('running'))).toBe(true)
		expect(isServerHashRun({ ...run('failed'), reason: 'folder-not-found' })).toBe(true)
	})

	it.each([
		['no object', 'run'],
		['no path', { ...run('done'), path: 1 }],
		['an unknown status', { ...run('done'), status: 'sleeping' }],
		['no listed flag', { ...run('done'), listed: 'yes' }],
		['a count that is no number', { ...run('done'), found: null }],
	])('refuses %s', (_name, value) => {
		expect(isServerHashRun(value)).toBe(false)
	})
})
