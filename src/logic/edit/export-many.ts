// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { defaultExportName, freeName } from './export-name.ts'

/** The photos of one export run so far; those that were left out are not among them. */
interface RunParts {
	readonly written: readonly unknown[]
	readonly failed: readonly unknown[]
	/** The photos the run has not answered. */
	readonly left: readonly unknown[]
}

/** How many photos a run answered, how many of them it wrote, and of how many. */
interface RunCounts {
	readonly done: number
	readonly written: number
	readonly total: number
}

/** The name of a run's next copy without its ending: the photo's default, with a counter where the run gave that name already or a RAW in the folder has it (EDIT-008.16, .18). */
export function runName(stem: string, hasEdit: boolean, taken: ReadonlySet<string>, raws?: ReadonlySet<string>): string {
	return freeName(defaultExportName(stem, hasEdit), taken, raws)
}

/** The counts of a run, for its progress and its report. */
export function runCounts({ written, failed, left }: RunParts): RunCounts {
	const done = written.length + failed.length
	return { done, written: written.length, total: done + left.length }
}
