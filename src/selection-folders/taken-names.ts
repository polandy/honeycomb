// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPreview } from './preview-model.ts'
import type { MovePhoto } from './trip-move-plan.ts'

import { ref, shallowRef } from 'vue'

/** What the page knows of the names in the target folders; `unknown` when one could not be read. */
export const NAMES_STATE = { CHECKING: 'checking', KNOWN: 'known', UNKNOWN: 'unknown' } as const
export type NamesState = typeof NAMES_STATE[keyof typeof NAMES_STATE]

/** The paths of the originals the scan and the tag runs name. */
export function scannedNames(folders: readonly FolderPreview[]): ReadonlySet<string> {
	return new Set(folders.flatMap((preview) => [
		...(preview.folder.originals ?? []),
		...preview.verdicts.flatMap((verdict) => verdict.facts.originals.flatMap((picture) => picture.members.map((member) => member.path))),
	]))
}

/** How many photos meet a taken name, one an earlier photo of the run takes included (SELFOLDERS-006.14). */
export function takenCount(photos: readonly MovePhoto[], names: ReadonlySet<string>): number {
	const used = new Set(names)
	let taken = 0
	for (const { files } of photos) {
		if (files.some((file) => used.has(file.path))) {
			taken += 1
		} else {
			files.forEach((file) => used.add(file.path))
		}
	}
	return taken
}

/** Reads the names in the target folders; only the answer for the latest targets counts. */
export function useTakenNames(list: (folder: string) => Promise<readonly string[]>, onError: (error: unknown) => void) {
	const listed = shallowRef<ReadonlySet<string>>(new Set())
	const state = ref<NamesState>(NAMES_STATE.KNOWN)
	let latest = 0

	/** Lists each folder once. */
	async function read(folders: readonly string[]): Promise<void> {
		latest += 1
		const own = latest
		state.value = NAMES_STATE.CHECKING
		const answers = await Promise.allSettled([...new Set(folders)].map(list))
		if (own !== latest) {
			return
		}
		const failed: readonly unknown[] = answers.flatMap((answer): unknown[] => ('reason' in answer ? [answer.reason] : []))
		failed.forEach((error) => onError(error))
		listed.value = new Set(answers.flatMap((answer) => ('value' in answer ? answer.value : [])))
		state.value = failed.length > 0 ? NAMES_STATE.UNKNOWN : NAMES_STATE.KNOWN
	}

	return { listed, state, read }
}
