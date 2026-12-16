// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyApi, CopyJob } from '../api/index.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Settings } from '../logic/settings.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { ToastAction } from '../shared/toast.ts'

import { fireAndLog } from '../shared/fire-and-log.ts'
import { loggedStorage } from '../shared/logged-storage.ts'
import { useCopyFlow } from './copy-flow.ts'
import { useCopyJob } from './copy-job.ts'

/** What the app gives the copy: its listing, settings, clock, storage and where it reports. */
export interface AppCopyDeps {
	readonly api: CopyApi
	readonly view: () => readonly Picture<ListingEntry>[]
	readonly settings: () => Settings
	readonly updateSettings: (patch: Partial<Settings>) => void
	readonly wait: (seconds: number) => Promise<void>
	readonly storage: BrowserStorage
	readonly user: string | null
	readonly toast: (message: string, action?: ToastAction | null, offer?: ToastAction) => void
	readonly error: (message: string) => void
	readonly openFolder: (path: string) => void
	/** A job ended with copies: the open folders may list them now. */
	readonly copied: (job: CopyJob) => void
}

/** The copy of the app: its dialog, the job it follows, and the job's row in the navigation; takes up a job the page finds on opening (MOVE-006.33). */
export function useAppCopy(deps: AppCopyDeps, jobs: Pick<Jobs, 'register'>) {
	const store = loggedStorage(deps.storage)
	const key = `honeycomb.copy.seen.${deps.user ?? ''}`
	const state: { flow?: ReturnType<typeof useCopyFlow> } = {}
	const job = useCopyJob({
		...deps.api,
		wait: deps.wait,
		seen: { get: () => Number(store.read(key)) || 0, set: (id) => store.write(key, String(id)) },
		toast: deps.toast,
		error: deps.error,
		openFolder: deps.openFolder,
		retry: (ended) => state.flow!.retry(ended),
		retryable: (ended) => state.flow!.retryable(ended),
		copied: deps.copied,
		nameOf: (fileId) => deps.view().flatMap((picture) => [picture.raw, picture.rendered, ...picture.sidecars]).find((entry) => entry?.fileId === fileId)?.path.split('/').pop() ?? null,
	})
	state.flow = useCopyFlow({ view: deps.view, settings: deps.settings, updateSettings: deps.updateSettings, probe: deps.api.probe, start: deps.api.start, job, toast: deps.toast, error: deps.error })
	jobs.register(job.asJob)
	fireAndLog(job.adopt(), 'Could not look for a copy job')
	return { flow: state.flow, job }
}
