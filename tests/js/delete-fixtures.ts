// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Decision, Flag } from '../../src/logic/decision.ts'
import type { QueuedPicture } from '../../src/logic/delete-queue.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { DeletedFile, DeleteFlowContext, DeleteKind, FreshCheck } from '../../src/trash/delete-flow.ts'
import type { PlannedDelete } from '../../src/trash/delete-start.ts'

import { ref, shallowRef } from 'vue'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../src/logic/pairing.ts'
import { withoutFiles } from '../../src/logic/trash-report.ts'
import { useDeleteFlow } from '../../src/trash/delete-flow.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

export const [PAIR, SINGLE, OTHER] = picturesOf([
	listingEntry(1, '/Trip/IMG_1.CR3', { mime: 'image/x-dcraw', size: 2048 }),
	listingEntry(2, '/Trip/IMG_1.JPG', { size: 1024 }),
	listingEntry(4, '/Trip/IMG_2.JPG', { size: 1024 }),
	listingEntry(5, '/Trip/IMG_3.JPG', { size: 1024 }),
]) as Picture<ListingEntry>[]

/** A check that lets every picture go. */
export const allPass = async (pictures: readonly Picture<ListingEntry>[]): Promise<FreshCheck> => ({ passed: pictures, skipped: [] })

/** The file ids of each queued picture. */
export const idsOf = (pictures: readonly QueuedPicture[]) => pictures.map(({ files }) => files.map(({ fileId }) => fileId))

/** A flow over the three pictures, PAIR and OTHER rejected, whose start asks for the plan at once and keeps it; `extra` replaces parts of its context. */
export function flow(extra: Partial<DeleteFlowContext> = {}) {
	const pictures = shallowRef<readonly Picture<ListingEntry>[]>([PAIR!, SINGLE!, OTHER!])
	const flags = new Map<unknown, Flag>([[PAIR, 'rejected'], [OTHER, 'rejected']])
	const toasts: string[] = []
	const reloads: number[] = []
	const decided: unknown[] = []
	const shown: (readonly QueuedPicture[])[] = []
	const plans: PlannedDelete[] = []
	const deletes: [readonly DeletedFile[], DeleteKind][] = []
	const loupe = ref<{ pictures: readonly Picture<ListingEntry>[], index: number } | null>({ pictures: [PAIR!, SINGLE!], index: 0 })
	const deleting = useDeleteFlow({
		pictures: () => pictures.value,
		view: () => pictures.value,
		decisionOf: (picture) => ({ ...UNDECIDED, flag: flags.get(picture) ?? 'unflagged' } as Decision),
		decide: (intent, chosen) => decided.push([intent, chosen]),
		flush: async () => {},
		current: (picture) => picture,
		check: allPass,
		pairing: () => DEFAULT_PAIRING_SETTINGS,
		folderSet: () => null,
		start: async (each, plan) => {
			shown.push(each)
			plans.push(await plan())
		},
		removeFiles: (fileIds) => {
			const { pictures: left, replaced } = withoutFiles(pictures.value, fileIds, DEFAULT_PAIRING_SETTINGS)
			pictures.value = left
			return replaced
		},
		loupe,
		toast: (message) => toasts.push(message),
		reload: () => reloads.push(1),
		onDeleted: (files, kind) => deletes.push([files, kind]),
		...extra,
	})
	return { deleting, pictures, flags, toasts, reloads, decided, shown, plans, loupe, deletes }
}
