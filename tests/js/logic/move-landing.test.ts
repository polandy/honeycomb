// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TargetFolder } from '../../../src/logic/move-plan.ts'

import { describe, expect, it } from 'vitest'
import { landingFolders, landingSegments } from '../../../src/logic/move-landing.ts'

const folder = (path: string, ...names: string[]): TargetFolder => ({ path, storage: '/', children: names.map((name, at) => ({ name, fileId: at + 1, etag: 'e' })) })

describe('landingFolders', () => {
	// spec: MOVE-004.35
	it('lists the target and each subfolder whose children tell the next one', () => {
		expect(landingFolders('/Out', '2026/2026-05-03_wed')).toEqual(['/Out', '/Out/2026'])
		expect(landingFolders('/Out', '')).toEqual([])
		expect(landingFolders('/', 'a')).toEqual(['/'])
	})
})

describe('landingSegments', () => {
	// spec: MOVE-004.35
	it('tags each subfolder exists or new, a new one making the rest new', () => {
		const folders = [folder('/Photos/Out', '2026', 'x.jpg'), folder('/Photos/Out/2026'), folder('/Photos/Out/2026/a')]

		expect(landingSegments('/Photos/Out', '2026/a/b', folders)).toEqual([
			{ name: 'Photos', state: 'chosen' },
			{ name: 'Out', state: 'chosen' },
			{ name: '2026', state: 'exists' },
			{ name: 'a', state: 'new' },
			{ name: 'b', state: 'new' },
		])
	})

	// spec: MOVE-004.35
	it('compares names case-insensitively', () => {
		expect(landingSegments('/Out', 'JOB', [folder('/Out', 'job')])[1]).toEqual({ name: 'JOB', state: 'exists' })
	})

	// spec: MOVE-004.35
	it('tags nothing while the probe runs or a parent was not probed', () => {
		expect(landingSegments('/Out', '2026', null)).toEqual([{ name: 'Out', state: 'chosen' }, { name: '2026', state: null }])
		expect(landingSegments('/Out', '2026', [])).toEqual([{ name: 'Out', state: 'chosen' }, { name: '2026', state: null }])
	})

	// spec: MOVE-004.35
	it('shows only the target without subfolders, and nothing for the root', () => {
		expect(landingSegments('/Out', '', [])).toEqual([{ name: 'Out', state: 'chosen' }])
		expect(landingSegments('/', 'a', [folder('/', 'a')])).toEqual([{ name: 'a', state: 'exists' }])
	})
})
