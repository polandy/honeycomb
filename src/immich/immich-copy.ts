// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichEntry } from '../logic/immich-asset.ts'
import type { Job } from '../shared/jobs.ts'
import type { CopyFlowContext } from './immich-copy-flow.ts'
import type { CopyPicture, RemovePictures, RestorePictures } from './immich-copy-job.ts'
import type { SidecarAfterCopy } from './immich-copy-sidecar.ts'
import type { RemoveConfirmContext } from './immich-remove-confirm.ts'

import { computed } from 'vue'
import { removablePictures } from '../logic/immich-remove-queue.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { uiLanguage } from '../shared/l10n.ts'
import { useImmichCopyFlow } from './immich-copy-flow.ts'
import { useImmichCopyJob } from './immich-copy-job.ts'
import { copyThenSidecar } from './immich-copy-sidecar.ts'
import { useImmichRemoveConfirm } from './immich-remove-confirm.ts'

/** The endpoints of the move to Nextcloud: the copy (IMMICH-008), the sidecar that follows it, Immich's check and the removal (IMMICH-009). */
export interface ImmichCopyApi {
	readonly facts: CopyFlowContext['facts']
	readonly check: CopyFlowContext['check']
	readonly copy: CopyPicture
	readonly lookupEmbeddedXmp: SidecarAfterCopy['lookupEmbeddedXmp']
	readonly saveSidecars: SidecarAfterCopy['saveSidecars']
	readonly writeCheck: RemoveConfirmContext['check']
	readonly remove: RemovePictures
	readonly restore: RestorePictures
}

/** What the copy needs of the app besides its endpoints. */
export type ImmichCopyContext = Omit<CopyFlowContext, 'facts' | 'check' | 'job' | 'runId' | 'language'> & {
	readonly api: ImmichCopyApi
	/** Adds the copy job to the app's job list. */
	readonly register: (job: Job) => void
	/** Whether the admin protects the originals, which hides the removal (IMMICH-009.16). */
	readonly originalsProtected?: boolean
}

/** The move to Nextcloud: the dialog, its run registered as a job and offered again after a reload, and the removal's confirmation (IMMICH-008, IMMICH-009). */
export function useImmichCopy(context: ImmichCopyContext) {
	const now = () => ({ epochMs: context.now(), offsetMinutes: -new Date(context.now()).getTimezoneOffset() })
	const job = useImmichCopyJob({ copy: copyThenSidecar({ ...context.api, now }), remove: context.api.remove, restore: context.api.restore, storage: context.storage, user: context.user })
	const confirm = useImmichRemoveConfirm({ check: context.api.writeCheck, originalsProtected: context.originalsProtected === true })
	const flow = useImmichCopyFlow({ ...context, facts: context.api.facts, check: context.api.check, job, language: uiLanguage(), runId: () => `copy-${context.now()}` })
	context.register(job.job)
	job.offerStored()
	/** Asks to remove the run's verified pictures from Immich (IMMICH-009.2). */
	function removeVerified() {
		const queue = job.queue.value
		if (queue !== null) {
			fireAndLog(confirm.ask(queue.connectionId, removablePictures(queue), job.startRemoval), 'Could not open the removal from Immich')
		}
	}

	/** Asks to remove *In Nextcloud* pictures selected in the grid, each an asset of its own (IMMICH-009.18). */
	function removeLater(connectionId: string, assets: readonly { readonly assetId: string, readonly name: string }[]) {
		const pictures = assets.map(({ assetId, name }) => ({ key: assetId, label: name, assetIds: [assetId] }))
		fireAndLog(confirm.ask(connectionId, pictures, () => job.startLater(`remove-${context.now()}`, connectionId, pictures)), 'Could not open the removal from Immich')
	}

	/** The assets this page's run verified in Nextcloud, and those it removed from Immich. */
	const here = computed(() => {
		const queue = job.queue.value
		const verified = new Set(queue === null ? [] : removablePictures(queue).flatMap(({ assetIds }) => assetIds))
		const removed = new Set((queue?.removal?.items ?? []).filter(({ state }) => state === 'removed').flatMap(({ assetIds }) => assetIds))
		return { verified, removed }
	})

	/** Whether the asset's copy is in Nextcloud and it is still in Immich, by the listing or this page's run (IMMICH-009.17). */
	function inNextcloud(asset: Pick<ImmichEntry, 'assetId' | 'inNextcloud'>): boolean {
		return !here.value.removed.has(asset.assetId) && (asset.inNextcloud === true || here.value.verified.has(asset.assetId))
	}

	return { job, flow, confirm, removeVerified, removeLater, inNextcloud }
}

/** The app's move to Nextcloud. */
export type ImmichCopy = ReturnType<typeof useImmichCopy>
