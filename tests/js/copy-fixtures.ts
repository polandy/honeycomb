// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyJob, CopyProbe, Folder } from '../../src/api/index.ts'
import type { CopyJobHooks } from '../../src/copy/copy-job.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'

import { vi } from 'vitest'
import { useCopyFlow } from '../../src/copy/copy-flow.ts'
import { useCopyJob } from '../../src/copy/copy-job.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

export const [PAIR, SINGLE] = picturesOf([
	listingEntry(1, '/In/A.RAF', { mime: 'image/x-fuji-raf', size: 100 }),
	listingEntry(2, '/In/A.JPG', { size: 10 }),
	listingEntry(4, '/In/B.JPG', { size: 20 }),
]) as [Picture<ListingEntry>, Picture<ListingEntry>]

export const PROBE: CopyProbe = { target: '/Sorted', writable: true, freeBytes: 5_000_000, neededBytes: 130, fits: true, inLibrary: false, existing: [], notPermitted: 0 }
export const counts = (fields: Partial<CopyJob['counts']> = {}): CopyJob['counts'] => ({ pending: 0, copied: 0, skipped: 0, failed: 0, undone: 0, ...fields })
export const copyJobOf = (fields: Partial<CopyJob> = {}): CopyJob => ({ id: 5, state: 'running', reason: null, target: '/Sorted', what: 'whole', conflict: 'suffix', writeDecisions: false, total: 2, counts: counts({ pending: 2 }), halfCopy: false, photos: [], createdAt: 1, updatedAt: 1, ...fields })

export const folderOf = (path: string): Folder => ({ name: path.split('/').pop()!, path, hasSubfolders: false, pictures: 0, picturesBelow: 0, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })

/** The copy flow and its job over fakes: the probe answers `probe`, a start answers `started`, the job asks `get` in turn. */
export function copyFixture(options: { probe?: Partial<CopyProbe>, started?: CopyJob, answers?: CopyJob[], settings?: object } = {}) {
	const answers = [...(options.answers ?? [copyJobOf({ state: 'done', counts: counts({ copied: 2 }) })])]
	const hooks = {
		list: vi.fn(async () => []),
		get: vi.fn(async () => answers.shift() ?? copyJobOf({ state: 'done', counts: counts({ copied: 2 }) })),
		stop: vi.fn(async () => copyJobOf({ state: 'stopping' })),
		undo: vi.fn(async () => copyJobOf({ state: 'undoing', counts: counts({ copied: 2 }) })),
		wait: vi.fn(async () => {}),
		seen: { get: () => 0, set: () => {} },
		toast: vi.fn(),
		error: vi.fn(),
		openFolder: vi.fn(),
		retry: vi.fn(async () => {}),
		retryable: () => true,
	} satisfies CopyJobHooks
	const job = useCopyJob(hooks)
	let settings = { ...DEFAULT_SETTINGS, libraryRoots: ['/Photos'], moveRecent: [], ...options.settings }
	const context = {
		view: () => [PAIR, SINGLE],
		settings: () => settings,
		updateSettings: vi.fn((patch: object) => {
			settings = { ...settings, ...patch }
		}),
		probe: vi.fn(async () => ({ ...PROBE, ...options.probe })),
		start: vi.fn(async () => options.started ?? copyJobOf()),
		job,
		toast: hooks.toast,
		error: hooks.error,
		flush: async () => {},
		current: (picture: Picture<ListingEntry>) => picture,
	}
	return { flow: useCopyFlow(context), job, hooks, context }
}
