// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RejectsRunApi } from '../api/rejects-run.ts'
import type { RestoreResponseFile } from '../api/rejects.ts'
import type { RestoreRequest } from '../logic/delete-queue.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { TrashResponseFile } from '../logic/trash-report.ts'

/** What the job calls: the server's run, restore, the clock and where it reports. */
export interface DeleteJobHooks {
	readonly run: RejectsRunApi
	readonly restore: (request: readonly RestoreRequest[]) => Promise<RestoreResponseFile[][]>
	/** Writes the waiting decisions, so the server checks what the user says now. */
	readonly flush: () => Promise<void>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
	readonly permanentDelete: () => boolean
	/** Whether a request's error says the originals are protected. */
	readonly protectedError: (error: unknown) => boolean
	readonly announce: (text: string) => void
	/** Runs the timer of the stall note. */
	readonly schedule: Schedule
	/** The files an answer took out of their folders, each told once. */
	readonly answered: (files: readonly TrashResponseFile[]) => void
	/** The files a restore brought back and the folders of their photos. */
	readonly restored: (fileIds: ReadonlySet<PictureId>, folders: ReadonlySet<string>) => void
	readonly ended: () => void
}
