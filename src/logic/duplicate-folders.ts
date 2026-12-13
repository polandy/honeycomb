// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { normalizeRoot } from './library-roots.ts'

const HOME = '/'

/** The folders with the input added at the end; unchanged for the home folder, an empty input or a folder already listed. */
export function addPriorityFolder(folders: readonly string[], input: string): string[] {
	const folder = normalizeRoot(input)
	return folder === HOME || folders.includes(folder) ? [...folders] : [...folders, folder]
}

/** The folders without `folder`. */
export function removePriorityFolder(folders: readonly string[], folder: string): string[] {
	return folders.filter((listed) => listed !== folder)
}

/** The folders with `folder` one place earlier (`-1`) or later (`1`); unchanged at an end or for an unknown folder. */
export function movePriorityFolder(folders: readonly string[], folder: string, step: -1 | 1): string[] {
	const from = folders.indexOf(folder)
	const to = from + step
	if (from < 0 || to < 0 || to >= folders.length) {
		return [...folders]
	}
	const moved = [...folders]
	moved.splice(from, 1)
	moved.splice(to, 0, folder)
	return moved
}
