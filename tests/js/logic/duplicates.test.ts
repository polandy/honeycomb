// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateGroup } from '../../../src/logic/duplicates.ts'

import { describe, expect, it } from 'vitest'
import { etagVersion, isDuplicateGroup, isDuplicateRun, keeperName, needsDecision, tierCounts, visibleGroups } from '../../../src/logic/duplicates.ts'
import { copy, file, group, keptCopy } from '../duplicates-fixtures.ts'

describe('isDuplicateGroup', () => {
	const RAW = JSON.parse(JSON.stringify(group('g'))) as unknown

	it('accepts a group as the server sends it, with or without a keeper', () => {
		expect(isDuplicateGroup(RAW)).toBe(true)
		expect(isDuplicateGroup({ ...(RAW as object), keeper: null, rule: null, savedBytes: null, reason: 'no-rule', status: 'decide' })).toBe(true)
	})

	// spec: DUPLICATES-002.21, DUPLICATES-002.22, DUPLICATES-006.27
	it.each(['version', 'unreadable', 'notPermitted', 'noTrashBin', 'tooLarge'] as const)('accepts a copy that stays for %s', (reason) => {
		expect(isDuplicateGroup({ ...(RAW as object), copies: [copy(1, file('a.jpg')), keptCopy(2, reason, file('b.jpg'))] })).toBe(true)
	})

	it.each([
		['no object', 7],
		['an unknown tier', { ...(RAW as object), tier: 'near' }],
		['an unknown status', { ...(RAW as object), status: 'fine' }],
		['a keeper that is no number', { ...(RAW as object), keeper: '0' }],
		['a rule that is unknown', { ...(RAW as object), rule: 'luck' }],
		['no copies', { ...(RAW as object), copies: [] }],
		['a file without an etag', { ...(RAW as object), copies: [{ lead: 1, folder: 'P', files: [{ fileId: 1, name: 'a.jpg', role: 'rendered' }] }] }],
		['a copy whose tags are no list', { ...(RAW as object), copies: [{ ...group('g').copies[0], tags: 'x' }] }],
		['a copy without its size facts', { ...(RAW as object), copies: [{ lead: 1, folder: 'P', files: [file('a.jpg')] }] }],
		['a file without a size', { ...(RAW as object), copies: [{ ...group('g').copies[0], files: [{ fileId: 1, name: 'a.jpg', etag: 'e', role: 'rendered' }] }] }],
		['a copy without files', { ...(RAW as object), copies: [{ lead: 1, folder: 'P' }] }],
		['a copy that does not say whether it stays', { ...(RAW as object), copies: [{ ...copy(1, file('a.jpg')), kept: undefined }] }],
		['a copy that stays for an unknown reason', { ...(RAW as object), copies: [{ ...copy(1, file('a.jpg')), kept: 'luck' }] }],
		['a copy without its lock', { ...(RAW as object), copies: [{ ...copy(1, file('a.jpg')), locked: undefined }] }],
	])('refuses %s', (_name, value) => {
		expect(isDuplicateGroup(value)).toBe(false)
	})
})

describe('isDuplicateRun', () => {
	const RUN = { state: 'running', done: 1, total: 5, phases: [{ phase: 'content', done: 1, total: 2 }] }

	it('accepts a run and refuses a malformed one', () => {
		expect(isDuplicateRun(RUN)).toBe(true)
		expect(isDuplicateRun({ ...RUN, state: 'paused' })).toBe(false)
		expect(isDuplicateRun({ ...RUN, done: '1' })).toBe(false)
		expect(isDuplicateRun({ ...RUN, phases: [{ phase: 'other', done: 1, total: 2 }] })).toBe(false)
	})
})

describe('the tier tabs and the list', () => {
	const groups = [
		group('a', { tier: 'same', savedBytes: 300 }),
		group('b', { tier: 'exact', savedBytes: 200 }),
		group('c', { tier: 'same', savedBytes: null, keeper: null, status: 'decide', reason: 'no-rule' }),
		group('d', { tier: 'exact', savedBytes: 100, status: 'check' }),
	]
	const ids = (list: readonly DuplicateGroup[]) => list.map((each) => each.id)

	// spec: DUPLICATES-004.5
	it('counts all groups and each tier', () => {
		expect(tierCounts(groups)).toEqual({ all: 4, exact: 2, same: 2 })
		expect(tierCounts([])).toEqual({ all: 0, exact: 0, same: 0 })
	})

	// spec: DUPLICATES-004.5
	it('lists the groups of the tab in the server order', () => {
		expect(ids(visibleGroups(groups, { tab: 'all', sort: 'saved', needsDecision: false }))).toEqual(['a', 'b', 'c', 'd'])
		expect(ids(visibleGroups(groups, { tab: 'same', sort: 'saved', needsDecision: false }))).toEqual(['a', 'c'])
	})

	// spec: DUPLICATES-004.6
	it('sorts by tier, exact first, keeping the server order inside a tier', () => {
		expect(ids(visibleGroups(groups, { tab: 'all', sort: 'tier', needsDecision: false }))).toEqual(['b', 'd', 'a', 'c'])
	})

	// spec: DUPLICATES-004.6
	it('keeps only the groups that need a decision or a check', () => {
		expect(needsDecision(groups[2]!)).toBe(true)
		expect(needsDecision(groups[3]!)).toBe(true)
		expect(needsDecision(groups[0]!)).toBe(false)
		expect(ids(visibleGroups(groups, { tab: 'all', sort: 'saved', needsDecision: true }))).toEqual(['c', 'd'])
	})
})

describe('keeperName', () => {
	// spec: DUPLICATES-004.4
	it('names the rendered file of the keeper, else its RAW, else nothing', () => {
		expect(keeperName(group('g', { copies: [copy(1, file('a.nef', 'raw'), file('a.jpg'), file('a.jpg.xmp', 'sidecar'))] }))).toBe('a.jpg')
		expect(keeperName(group('g', { copies: [copy(1, file('a.nef', 'raw'))] }))).toBe('a.nef')
		expect(keeperName(group('g', { keeper: null }))).toBeNull()
	})
})

describe('etagVersion', () => {
	it('is the same for an etag and differs for another', () => {
		expect(etagVersion('abc')).toBe(etagVersion('abc'))
		expect(etagVersion('abc')).not.toBe(etagVersion('abd'))
		expect(etagVersion('')).toBe(0)
		expect(Number.isInteger(etagVersion('a-long-etag-6f1c9b'))).toBe(true)
	})
})
