// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../../src/logic/server-hash-runs.ts'

import { describe, expect, it } from 'vitest'
import { serverRunCoverage, serverRunText } from '../../src/hashes/server-hash-runs-text.ts'

const run = (fields: Partial<ServerHashRun>): ServerHashRun => ({ path: '/Photos', status: 'running', found: 0, hashed: 0, failed: 0, listed: false, reason: null, failedPaths: [], updatedAt: 0, ...fields })

describe('serverRunText', () => {
	// spec: SERIES-011.13
	it.each([
		['a waiting run', run({ status: 'pending' }), 'Waiting'],
		['a run still listing', run({ hashed: 1_200, found: 1_500 }), 'Hashing… 1,200 done, 1,500 found so far'],
		['a run that listed every page', run({ hashed: 4, failed: 1, found: 10, listed: true }), 'Hashing 5 of 10 photos…'],
		['a done run', run({ status: 'done', hashed: 2_000, found: 2_000, listed: true }), 'Hashed 2,000 photos'],
		['a done run with failures', run({ status: 'done', hashed: 8, failed: 2, found: 10, listed: true }), 'Hashed 8 photos · 2 cannot be compared'],
		['a done run where every photo fails', run({ status: 'done', hashed: 0, failed: 65, found: 65, listed: true }), 'None of the 65 photos can be compared'],
		['a done run where the one photo fails', run({ status: 'done', hashed: 0, failed: 1, found: 1, listed: true }), 'None of the 1 photo can be compared'],
		['a done run that hashed nothing new beside failures', run({ status: 'done', hashed: 0, failed: 773, found: 1_000, listed: true }), 'Nothing new since the last run · 773 cannot be compared'],
		['a done run with nothing missing', run({ status: 'done', listed: true }), 'Up to date'],
		['a missing folder', run({ status: 'failed', reason: 'folder-not-found' }), 'Failed: the folder no longer exists.'],
		['an unreadable folder', run({ status: 'failed', reason: 'folder-not-readable' }), 'Failed: the folder cannot be read.'],
		['a run that broke off', run({ status: 'failed', reason: 'error' }), 'Failed: the run broke off. The next run goes on from there.'],
	])('says %s', (_name, value, text) => {
		expect(serverRunText(value)).toBe(text)
	})
})

describe('serverRunCoverage', () => {
	// spec: SERIES-011.19
	it.each([
		['a pass with failures', run({ status: 'done', hashed: 8, failed: 2, found: 10, listed: true }), '8 of 10 photos compared'],
		['a pass where every photo fails', run({ status: 'done', hashed: 0, failed: 65, found: 65, listed: true }), null],
		['a pass that hashed nothing new beside failures', run({ status: 'done', hashed: 0, failed: 2, found: 10, listed: true }), '8 of 10 photos compared'],
		['multi-digit numbers', run({ status: 'done', hashed: 53_131, failed: 773, found: 53_904, listed: true }), '53,131 of 53,904 photos compared'],
		['a pass without failures', run({ status: 'done', hashed: 8, found: 8, listed: true }), null],
		['a run still going', run({ hashed: 8, failed: 2, found: 10 }), null],
		['a failed run', run({ status: 'failed', reason: 'error', failed: 2, found: 10 }), null],
	])('says %s', (_name, value, text) => {
		expect(serverRunCoverage(value)).toBe(text)
	})
})
