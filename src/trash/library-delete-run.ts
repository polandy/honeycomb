// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ChunkLimits } from '../logic/request-chunks.ts'
import type { TrashExpectation, TrashRequestFile, TrashResponseFile } from '../logic/trash-report.ts'

import { sendInChunks, TRASH_CHUNK_LIMITS } from '../logic/request-chunks.ts'

const EXPECT: TrashExpectation = 'rejected'
/** The results of a file that left its folder. */
export const MOVED: ReadonlySet<string> = new Set(['trashed', 'deleted'])
/** The results of a file that stays because its picture is no longer rejected or changed. */
export const STAYED: ReadonlySet<string> = new Set(['decisionChanged', 'changed'])
const UNKEPT = new Set(['noTrashBin', 'tooLarge'])
const SIBLING = 'skipped'

/** What the run asks of the page: the trash endpoint, whether *Stop* was pressed, and where to show progress. */
export interface LibraryDeleteHooks {
	readonly trash: (chunk: readonly (readonly TrashRequestFile[])[], expect: TrashExpectation) => Promise<TrashResponseFile[][]>
	readonly stopped: () => boolean
	readonly progress: (done: number, total: number) => void
}

/** How a library delete ended (DELETE-005.11–14). */
export interface LibraryDeleteOutcome {
	readonly answers: TrashResponseFile[][]
	readonly moved: number
	readonly stayed: number
	readonly failed: TrashResponseFile[]
	readonly unkept: number[]
	readonly notMoved: number
	readonly stopped: boolean
	readonly error: unknown
}

/** Moves the rejected pictures to the trash bin in chunks with `expect: rejected`, until done, stopped or a request fails (ADR 0029, ADR 0040). */
export async function runLibraryDelete(request: readonly (readonly TrashRequestFile[])[], hooks: LibraryDeleteHooks, limits: ChunkLimits = TRASH_CHUNK_LIMITS): Promise<LibraryDeleteOutcome> {
	const sent = await sendInChunks(request, (chunk) => hooks.trash(chunk, EXPECT), (done) => hooks.progress(done, request.length), limits, { stopped: hooks.stopped })
	const files = sent.answers.flat()
	return {
		answers: sent.answers,
		moved: sent.answers.filter((picture) => picture.some((file) => MOVED.has(file.result)) && !picture.some((file) => STAYED.has(file.result))).length,
		stayed: sent.answers.filter((picture) => picture.some((file) => STAYED.has(file.result))).length,
		failed: files.filter((file) => !MOVED.has(file.result) && !STAYED.has(file.result) && !UNKEPT.has(file.result) && file.result !== SIBLING),
		unkept: files.filter((file) => UNKEPT.has(file.result)).map((file) => file.fileId),
		notMoved: sent.unanswered.length + sent.unsent.length,
		stopped: hooks.stopped(),
		error: sent.failure?.error ?? null,
	}
}
