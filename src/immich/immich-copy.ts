// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Job } from '../shared/jobs.ts'
import type { CopyFlowContext } from './immich-copy-flow.ts'
import type { CopyPicture } from './immich-copy-job.ts'

import { uiLanguage } from '../shared/l10n.ts'
import { useImmichCopyFlow } from './immich-copy-flow.ts'
import { useImmichCopyJob } from './immich-copy-job.ts'

/** The endpoints of the move to Nextcloud's copy phase (IMMICH-008). */
export interface ImmichCopyApi {
	readonly facts: CopyFlowContext['facts']
	readonly check: CopyFlowContext['check']
	readonly copy: CopyPicture
}

/** What the copy needs of the app besides its endpoints. */
export type ImmichCopyContext = Omit<CopyFlowContext, 'facts' | 'check' | 'job' | 'runId' | 'language'> & {
	readonly api: ImmichCopyApi
	/** Adds the copy job to the app's job list. */
	readonly register: (job: Job) => void
}

/** The move to Nextcloud: the dialog, and its copy run registered as a job and offered again after a reload (IMMICH-008). */
export function useImmichCopy(context: ImmichCopyContext) {
	const job = useImmichCopyJob({ copy: context.api.copy, storage: context.storage, user: context.user })
	const flow = useImmichCopyFlow({ ...context, facts: context.api.facts, check: context.api.check, job, language: uiLanguage(), runId: () => `copy-${context.now()}` })
	context.register(job.job)
	job.offerStored()
	return { job, flow }
}

/** The app's move to Nextcloud. */
export type ImmichCopy = ReturnType<typeof useImmichCopy>
