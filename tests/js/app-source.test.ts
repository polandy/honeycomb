// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderSetOpeningCull } from '../../src/app/app-source.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'
import type { HistoryApi } from '../../src/shared/browser-location.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useFolderSetOpening } from '../../src/app/app-source.ts'
import { pageHash } from '../../src/logic/browse-address.ts'
import { locationHash } from '../../src/logic/cull-location.ts'
import { NO_ACCESS } from '../../src/logic/writability.ts'

const TRIP: FolderSet = { paths: ['/Trip'], subfolders: false }

/** A folder set opening over fakes that record each step; `open` and `shown` are the starting state. */
function opening(open: FolderSet | null = null, shown: number | null = null, hash = '', away = ref(false), listing = ref(false), failing: (() => Promise<void>) | null = null) {
	const steps: string[] = []
	const written: string[] = []
	const location: HistoryApi = { read: () => hash, write: (next) => written.push(next), push: (next) => written.push(next), entry: () => 0, back: () => undefined }
	const cull: FolderSetOpeningCull = {
		folderSet: () => open,
		shownFileId: () => shown,
		away: () => away.value,
		opening: () => listing.value,
		pageView: () => 'cull',
		openBrowse: async (address) => {
			steps.push(`browse ${address?.path ?? 'entry'}`)
			return null
		},
		open: (set) => steps.push(`open ${set.paths.join(',')}`),
		list: async (set, openCull, opened) => {
			steps.push(`list ${set.paths.join(',')}`)
			if (failing !== null) {
				// A bound, so an endless retry fails the test instead of hanging it.
				return steps.length > 5 ? undefined : failing()
			}
			openCull(set, [], NO_ACCESS)
			opened()
		},
		openPosition: async (position, opener) => {
			steps.push(`position ${position.fileId}`)
			opener.open(position.folderSet, [], NO_ACCESS)
			opener.resumeAt(position.fileId)
			opener.resumeOpen()
		},
		settleSteps: async () => void steps.push('settle'),
		offer: () => steps.push('offer'),
		resumeAt: (fileId) => steps.push(`resume at ${fileId}`),
		resume: () => steps.push('resume'),
		showCull: () => steps.push('show cull'),
		leave: () => steps.push('leave'),
		choose: (target) => steps.push(`choose ${target}`),
	}
	return { steps, written, source: useFolderSetOpening(location, cull) }
}

describe('useFolderSetOpening', () => {
	// spec: XMP-008.24
	it('opens a confirmed folder set once the waiting steps are decided, and offers its resume position', async () => {
		const { steps, source } = opening()

		source.confirm(TRIP, [], NO_ACCESS)
		expect(steps).toEqual(['settle'])
		await flushPromises()

		expect(steps).toEqual(['settle', 'open /Trip', 'offer'])
	})

	it('opens a listed folder set with the resume offer when no picture is named', async () => {
		const { steps, source } = opening()

		await source.openAt(TRIP, null)

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])
	})

	it('opens a listed folder set at the named picture, without the offer', async () => {
		const { steps, source } = opening()

		await source.openAt(TRIP, 7)

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'resume at 7'])
	})

	it('reloads the open folder set at the picture the loupe shows', async () => {
		const { steps, source } = opening(TRIP, 4)

		source.reload()
		await Promise.resolve()

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'resume at 4'])
	})

	// spec: DELETE-002.46
	it('waits with a reload behind another screen until that closes, once, and lists nothing twice', async () => {
		const away = ref(true)
		const { steps, source } = opening(TRIP, null, '', away)

		source.reload(true)
		await flushPromises()
		expect(steps).toEqual([])

		away.value = false
		await flushPromises()
		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])

		away.value = true
		await flushPromises()
		away.value = false
		await flushPromises()
		expect(steps).toHaveLength(3)
	})

	// spec: DELETE-002.46
	it('forgets a waiting reload when the folder set was listed anew on the way back', async () => {
		const away = ref(true)
		const { steps, source } = opening(TRIP, null, '', away)
		source.reload(true)

		await source.openAt(TRIP, null)
		away.value = false
		await flushPromises()

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])
	})

	// spec: DELETE-002.46
	it('never replaces the folder set chosen on the way back, and reloads the old one only when that does not open', async () => {
		const away = ref(true)
		const listing = ref(false)
		const { steps, source } = opening(TRIP, null, '', away, listing)
		source.reload(true)

		listing.value = true
		away.value = false
		await flushPromises()
		expect(steps).toEqual([])

		listing.value = false
		await flushPromises()
		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])
	})

	// spec: DELETE-002.46
	it('waits with a reload while another folder set opens from the shown grid', async () => {
		const listing = ref(true)
		const { steps, source } = opening(TRIP, null, '', ref(false), listing)

		source.reload(true)
		await flushPromises()
		expect(steps).toEqual([])

		listing.value = false
		await flushPromises()
		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])
	})

	// spec: DELETE-002.46
	it('tries a waiting reload once, also when its listing fails', async () => {
		const away = ref(true)
		const listing = ref(false)
		const { steps, source } = opening(TRIP, null, '', away, listing, async () => {
			listing.value = true
			await Promise.resolve()
			listing.value = false
		})
		source.reload(true)

		away.value = false
		await flushPromises()

		expect(steps).toEqual(['list /Trip'])
	})

	// spec: DELETE-002.46
	it('reloads at once behind nothing', async () => {
		const { steps, source } = opening(TRIP)

		source.reload(true)
		await flushPromises()

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'offer'])
	})

	it('reloads nothing while no folder set is open', () => {
		const { steps, source } = opening()

		source.reload()

		expect(steps).toEqual([])
	})

	it('opens a recent position, leaving the picker and the folders home before it resumes', async () => {
		const { steps, source } = opening()

		source.openRecent({ folderSet: TRIP, fileId: 3, decided: 1, total: 2 })
		await Promise.resolve()

		expect(steps).toEqual(['position 3', 'open /Trip', 'resume at 3', 'show cull', 'leave', 'resume'])
	})

	it('opens the cull the address names at its picture', async () => {
		const { steps } = opening(null, null, locationHash(TRIP, 9))
		await Promise.resolve()

		expect(steps).toEqual(['list /Trip', 'open /Trip', 'resume at 9'])
	})

	it('keeps the address on the open cull', () => {
		const { written } = opening(TRIP, 4)

		expect(written).toEqual([pageHash(TRIP, 'cull', 4)])
	})
})
