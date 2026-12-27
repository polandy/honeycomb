// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyApi } from '../api/index.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Settings } from '../logic/settings.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { Jobs } from '../shared/jobs.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { CopyFlowContext } from './copy-flow.ts'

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
	readonly error: (message: string, action?: ToastAction | null) => void
	readonly openFolder: (path: string) => void
	readonly folderSet: () => FolderSet | null
	/** Lists the open folders again, as a copy into them ended. */
	readonly reload: () => void
	readonly flush: CopyFlowContext['flush']
	readonly current: CopyFlowContext['current']
}

/** The copy of the app: its dialog, the job it follows, and the job's row in the navigation; takes up a job the page finds on opening (MOVE-006.33). */
export function useAppCopy(deps: AppCopyDeps, jobs: Pick<Jobs, 'register'>) {
	const store = loggedStorage(deps.storage)
	const key = `honeycomb.copy.seen.${deps.user ?? ''}`
	/** Lists the open folders again when a copy went into one of them or below an included one. */
	const copiedInto = (target: string) => {
		const set = deps.folderSet()
		if (set !== null && set.paths.some((path) => target === path || (set.subfolders && target.startsWith(`${path}/`)))) {
			deps.reload()
		}
	}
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
		copied: (ended) => copiedInto(ended.target),
		nameOf: (fileId) => deps.view().flatMap((picture) => [picture.raw, picture.rendered, ...picture.sidecars]).find((entry) => entry?.fileId === fileId)?.path.split('/').pop() ?? null,
	})
	state.flow = useCopyFlow({ view: deps.view, settings: deps.settings, updateSettings: deps.updateSettings, probe: deps.api.probe, start: deps.api.start, job, toast: deps.toast, error: deps.error, flush: deps.flush, current: deps.current })
	jobs.register(job.asJob)
	fireAndLog(job.adopt(), 'Could not look for a copy job')
	return { flow: state.flow, job }
}
