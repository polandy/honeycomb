// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { MoveRequestFile } from '../../src/logic/move-plan.ts'
import type { MoveResponseFile } from '../../src/logic/move-report.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { ChunkLimits } from '../../src/logic/request-chunks.ts'
import type { Settings } from '../../src/logic/settings.ts'
import type { MoveFlowContext, MoveRecorder } from '../../src/move/move-flow-context.ts'
import type { ToastAction } from '../../src/shared/toast.ts'

import { ref, shallowRef } from 'vue'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../src/logic/pairing.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { withoutFiles } from '../../src/logic/trash-report.ts'
import { useMoveFlow } from '../../src/move/move-flow.ts'
import { listingEntry } from './logic/listing-entries.ts'

const ENTRIES = [
	listingEntry(1, '/Trip/IMG_1.CR3', { size: 2048 }),
	listingEntry(2, '/Trip/IMG_1.JPG', { size: 1024 }),
	listingEntry(4, '/Trip/IMG_2.JPG', { size: 1024 }),
	listingEntry(5, '/Trip/sunset.JPG', { size: 1024 }),
]

export type Answer = (request: MoveRequestFile[][]) => Promise<MoveResponseFile[][]>

/** Answers every file as moved to its requested path, with the same id unless `newId` says otherwise. */
export const allMoved = (newId = (fileId: number) => fileId): Answer => async (request) => request.map((files) => files.map(({ fileId, path }) => ({ fileId, result: 'moved', replaced: false, path, newFileId: newId(fileId), etag: `moved-${fileId}` })))

/** The folder below `/Out` a held file `A/IMG_1.JPG` is in. */
const heldFolder = (name: string) => (name.includes('/') ? `/Out/${name.slice(0, name.lastIndexOf('/'))}` : '/Out')

/** A flow over the pictures of `listed` (the fixture's entries by default), the folder `/Out` holding `held` (a path below it puts the file in that subfolder), folders on the `storages` named (else `/`), with a move endpoint answering `answer`, `recent` targets and the open folder set's `blocked` folders, `record` keeping its progress, `flush` writing the waiting sidecars `current` giving honeycomb's sidecar saves and `check` listing the pictures again. */
export function moveFlow(answer: Answer = allMoved(), { held = [] as string[], template = '{name}.{ext}', probe = undefined as (() => Promise<never>) | undefined, chunks = undefined as ChunkLimits | undefined, storages = {} as Record<string, string>, flush = async () => {}, current = (picture: Picture<ListingEntry>) => picture, check = (async (pictures) => ({ passed: pictures, skipped: [] })) as MoveFlowContext['check'], listed = ENTRIES, recent = ['/Old', '/Fav'], blocked = ['/Trip'], record = undefined as MoveRecorder | undefined } = {}) {
	const entries = shallowRef<ListingEntry[]>(listed)
	const pictures = shallowRef<Picture<ListingEntry>[]>(pairPictures(listed, DEFAULT_PAIRING_SETTINGS))
	const settings = shallowRef<Settings>({ ...DEFAULT_SETTINGS, moveFavourites: ['/Fav'], moveRecent: recent, moveTemplate: template })
	const toasts: { message: string, action: ToastAction | null }[] = []
	const errors: string[] = []
	const errorActions: (ToastAction | null)[] = []
	const sent: MoveRequestFile[][][] = []
	const probed: string[][] = []
	const reloads: true[] = []
	const sources: string[][] = []
	const storageOf = (path: string) => storages[path] ?? '/'
	const listing = ref<object>({})
	const loupe = ref<{ pictures: readonly Picture<ListingEntry>[], index: number } | null>(null)
	const moving = useMoveFlow({
		view: () => pictures.value,
		settings: () => settings.value,
		updateSettings: (patch) => {
			settings.value = { ...settings.value, ...patch }
		},
		probe: probe ?? (async (folders, from) => {
			probed.push([...folders])
			sources.push([...from])
			return {
				folders: folders.map((path) => ({ path, storage: storageOf(path), children: held.flatMap((name, index) => (heldFolder(name) === path ? [{ name: name.slice(name.lastIndexOf('/') + 1), fileId: 90 + index, etag: 'held' }] : [])) })),
				sources: from.map((path) => ({ path, storage: storageOf(path) })),
			}
		}),
		flush,
		current,
		check,
		move: async (request) => {
			sent.push(request.map((files) => [...files]))
			return answer(request.map((files) => [...files]))
		},
		removeFiles: (fileIds) => {
			const { pictures: left, replaced } = withoutFiles(pictures.value, fileIds, DEFAULT_PAIRING_SETTINGS)
			pictures.value = left
			entries.value = entries.value.filter((entry) => !fileIds.has(entry.fileId))
			return replaced
		},
		restoreFiles: (restored) => {
			entries.value = [...entries.value, ...restored]
			pictures.value = pairPictures(entries.value, DEFAULT_PAIRING_SETTINGS)
		},
		loupe,
		listing: () => listing.value,
		toast: (message, action = null) => toasts.push({ message, action }),
		error: (message, action = null) => {
			errors.push(message)
			errorActions.push(action)
		},
		reload: () => reloads.push(true),
		blocked: () => blocked,
		offset: () => 0,
		chunks,
		record,
	})
	const [pair, single, sunset] = pictures.value as [Picture<ListingEntry>, Picture<ListingEntry>, Picture<ListingEntry>]
	return { moving, pictures, entries, settings, toasts, errors, errorActions, reloads, sent, probed, sources, loupe, listing, pair, single, sunset }
}
