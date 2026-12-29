// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../../src/logic/browse-preset.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { ResumePosition } from '../../src/logic/resume-position.ts'

import { ref, shallowRef } from 'vue'
import { useResume } from '../../src/folders/resume.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

export const SET: FolderSet = { paths: ['/Trip'], subfolders: false }
export const first = pictureOf(listingEntry(1, '/Trip/A.JPG'))
export const second = pictureOf(listingEntry(2, '/Trip/B.NEF'), listingEntry(3, '/Trip/B.JPG'))
export const third = pictureOf(listingEntry(4, '/Trip/C.JPG'))
export const stored = (fileId: number, folderSet = SET) => ({ folderSet, fileId, decided: 1, total: 3, updatedAt: 5 })

/** A save the test settles by hand. */
export function pending() {
	let settle = (_failed: boolean) => {}
	const promise = new Promise<void>((resolve, reject) => {
		settle = (failed) => (failed ? reject(new Error('offline')) : resolve())
	})
	return { promise, settle }
}

/** The resume flow over a fake server that answers `positions`; saves settle as `save` says. */
export function resumeOn(positions: () => Promise<unknown>, save: () => Promise<void> = async () => undefined) {
	const saved: ResumePosition[] = []
	const seconds: number[] = []
	let active = 0
	const opened: number[] = []
	const folderSet = ref<FolderSet | null>(SET)
	const pictures = shallowRef<Picture<ListingEntry>[]>([first, second, third])
	const view = shallowRef<Picture<ListingEntry>[]>([first, second, third])
	const progress = ref({ decided: 0, total: 3 })
	const shown = shallowRef<Picture<ListingEntry> | null>(null)
	const reading = ref(false)
	const unknown = ref(false)
	const pageView = ref<PageView>('cull')
	const focused = ref<number | null>(null)
	const recorded = ref(0)
	const resume = useResume({
		loadPositions: positions,
		savePosition: (position, activeSeconds) => {
			saved.push(position)
			seconds.push(activeSeconds)
			return save()
		},
	}, {
		folderSet: () => folderSet.value,
		pictures: () => pictures.value,
		view: () => view.value,
		progress: () => progress.value,
		decidedOf: () => false,
		countState: () => (reading.value ? 'settling' : unknown.value ? 'unknown' : 'final'),
		shown: () => shown.value,
		pageView: () => pageView.value,
		focused: () => focused.value,
		recorded: () => recorded.value,
		openLoupe: (index) => opened.push(index),
		takeActiveSeconds: () => {
			const taken = active
			active = 0
			return taken
		},
		giveBackActiveSeconds: (more) => {
			active += more
		},
	})
	return { ...resume, saved, seconds, act: (more: number) => (active += more), opened, folderSet, pictures, view, progress, shown, reading, unknown, pageView, focused, recorded }
}
