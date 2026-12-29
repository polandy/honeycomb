// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyPictureRequest } from '../api/immich-copy.ts'
import type { Folder } from '../api/index.ts'
import type { CopyAssetFacts, SelectedAsset } from '../logic/immich-copy-pictures.ts'
import type { CheckAnswer, ConflictChoice, PlannedCopy } from '../logic/immich-copy-plan.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { ImmichCopyJob } from './immich-copy-job.ts'

import { computed, ref, shallowRef } from 'vue'
import { copySources } from '../logic/immich-copy-pictures.ts'
import { BY_MONTH_AND_EVENT, copyCounts, DEFAULT_COPY_TARGET, followsCopy, landingFolders, planCopies, renderCopies, requestName } from '../logic/immich-copy-plan.ts'
import { createCopyQueue, IDENTICAL } from '../logic/immich-copy-queue.ts'
import { jobCodeReady, usesJobCode } from '../logic/job-codes.ts'
import { parseNameTemplate } from '../logic/name-template/parse.ts'
import { DEFAULT_NAME_TEMPLATE } from '../logic/name-template/presets.ts'
import { writeSidecar } from '../logic/xmp/merge.ts'
import { readStored, writeStored } from '../shared/browser-storage.ts'
import { logger } from '../shared/logger.ts'

/** The patterns the destination offers, the first the default (IMMICH-008.4). */
export const COPY_PATTERNS = [
	{ id: 'month', template: BY_MONTH_AND_EVENT },
	{ id: 'day', template: DEFAULT_NAME_TEMPLATE },
	{ id: 'keep', template: '{name}.{ext}' },
	{ id: 'custom', template: null },
] as const

/** A pattern of the destination. */
export type CopyPatternId = typeof COPY_PATTERNS[number]['id']

/** The steps of the dialog; the removal from Immich follows in the job panel (IMMICH-009). */
export type CopyStep = 'destination' | 'names' | 'confirm'

/** What the flow asks of the app: the endpoints, the folder tree, storage, clock, language and the job it starts. */
export interface CopyFlowContext {
	readonly facts: (connectionId: string, assetIds: readonly string[]) => Promise<CopyAssetFacts[]>
	readonly check: (connectionId: string, target: string, pictures: readonly CopyPictureRequest[]) => Promise<{ writable: boolean, answers: CheckAnswer[] }>
	readonly listFolders: (path: string) => Promise<Folder[]>
	readonly job: ImmichCopyJob
	readonly storage: BrowserStorage
	readonly user: string | null
	readonly language: string
	readonly now: () => number
	readonly runId: () => string
}

const REMEMBERED = 'honeycomb.immichCopy.last.'

/** The move to Nextcloud's dialog: select, destination, new names and copy (IMMICH-008). */
export function useImmichCopyFlow(context: CopyFlowContext) {
	const open = ref(false)
	const step = ref<CopyStep>('destination')
	const connectionId = ref('')
	const selected = shallowRef<readonly SelectedAsset[]>([])
	const facts = shallowRef<ReadonlyMap<string, CopyAssetFacts>>(new Map())
	const loading = ref(false)
	const failed = ref(false)
	const checking = ref(false)
	const target = ref(DEFAULT_COPY_TARGET)
	const pickerOpen = ref(false)
	const event = ref('')
	const pattern = ref<CopyPatternId>('month')
	const custom = ref(BY_MONTH_AND_EVENT)
	const keepEventTogether = ref(true)
	const motion = ref(true)
	const rejects = ref(false)
	const answers = shallowRef<readonly CheckAnswer[]>([])
	const writable = ref(true)
	const choices = shallowRef<ReadonlyMap<string, ConflictChoice>>(new Map())
	const again = shallowRef<ReadonlySet<string>>(new Set())
	const view = ref<'all' | 'conflicts' | 'skipped'>('all')

	const templateText = computed(() => COPY_PATTERNS.find(({ id }) => id === pattern.value)?.template ?? custom.value)
	const parsed = computed(() => parseNameTemplate(templateText.value))
	const sources = computed(() => copySources(selected.value, facts.value, { motion: motion.value, rejects: rejects.value }))
	const rendered = computed(() => (parsed.value.ok ? renderCopies(sources.value.sources, { template: parsed.value.template, jobCode: event.value, language: context.language, keepEventTogether: keepEventTogether.value }) : []))
	const plan = computed<PlannedCopy[]>(() => planCopies(rendered.value, answers.value, (key) => choices.value.get(key) ?? 'suffix', (key) => again.value.has(key)))
	const counts = computed(() => copyCounts(plan.value))
	const landing = computed(() => landingFolders(rendered.value))
	/** Why *Next* waits on the destination, or null (IMMICH-008.5). */
	const waitsFor = computed<'loading' | 'pattern' | 'event' | 'nothing' | null>(() => {
		if (loading.value || failed.value) {
			return 'loading'
		}
		if (!parsed.value.ok) {
			return 'pattern'
		}
		if (usesJobCode(parsed.value.template) && !jobCodeReady(event.value)) {
			return 'event'
		}
		return sources.value.sources.length === 0 ? 'nothing' : null
	})
	const shown = computed(() => plan.value.filter(({ state, copies }) => view.value === 'all' || (view.value === 'conflicts' ? state === 'conflict' || state === 'skipped' : !copies)))

	/** Opens the dialog for the selected assets of the connection; an album's name fills the event (IMMICH-008.1, IMMICH-008.5). */
	async function start(connection: string, assets: readonly SelectedAsset[], albumName: string | null) {
		connectionId.value = connection
		selected.value = assets
		answers.value = []
		choices.value = new Map()
		again.value = new Set()
		event.value = albumName ?? ''
		step.value = 'destination'
		view.value = 'all'
		restoreRemembered()
		open.value = true
		loading.value = true
		failed.value = false
		try {
			facts.value = new Map((await context.facts(connection, assets.map(({ assetId }) => assetId))).map((each) => [each.assetId, each]))
		} catch (error) {
			logger.error('Could not read the photos from Immich for the copy', { error })
			failed.value = true
		} finally {
			loading.value = false
		}
	}

	/** The check request of each rendered picture. */
	function pictureRequests(): CopyPictureRequest[] {
		return rendered.value.map((copy) => ({
			folder: copy.folder,
			name: requestName(copy),
			files: copy.source.members.map((member, index) => ({ assetId: member.assetId, extension: copy.extensions[index]!, size: member.size, checksum: member.checksum })),
			sidecar: copy.sidecar,
		}))
	}

	/** Goes to the new names once the target answered what it holds (IMMICH-008.11). */
	async function toNames() {
		if (waitsFor.value !== null) {
			return
		}
		checking.value = true
		try {
			const checked = await context.check(connectionId.value, target.value, pictureRequests())
			answers.value = checked.answers
			writable.value = checked.writable
			step.value = 'names'
		} catch (error) {
			logger.error('Could not check the target folder for the copy', { error })
			failed.value = true
		} finally {
			checking.value = false
		}
	}

	/** Sets the choice for a conflict: add a suffix or skip (IMMICH-008.10). */
	function choose(key: string, choice: ConflictChoice) {
		choices.value = new Map([...choices.value, [key, choice]])
	}

	/** Copies a picture anew although a verified copy of it lies elsewhere (IMMICH-008.33). */
	function copyAgain(key: string) {
		again.value = new Set([...again.value, key])
	}

	/** Starts the copy of every picture that copies, the decision in a new sidecar, and closes the dialog (IMMICH-008.20). */
	function copy() {
		const time = { epochMs: context.now(), offsetMinutes: -new Date(context.now()).getTimezoneOffset() }
		// An identical picture and one copied before are sent too: the server finds them again and they count as verified (IMMICH-008.18, .32).
		const items = plan.value.map((planned) => ({
			key: planned.source.key,
			label: planned.source.names.join(' + '),
			folder: planned.folder,
			name: planned.requestName,
			members: planned.source.members.map(({ assetId }, index) => ({ assetId, extension: planned.extensions[index]! })),
			// The sidecar of an identical JPEG alone may be missing after a broken run; the server says so (IMMICH-008.29).
			sidecar: planned.sidecar === null || !(planned.copies || planned.before !== null || (planned.state === IDENTICAL && followsCopy(planned.sidecar))) ? null : { extension: planned.sidecar, bytes: base64(writeSidecar(null, planned.source.decision, planned.source.pair, time)) },
			before: planned.before !== null,
			conflict: planned.state === 'skipped' ? 'skip' as const : 'suffix' as const,
			bytes: planned.source.bytes,
		}))
		remember()
		open.value = false
		context.job.start(createCopyQueue(context.runId(), connectionId.value, target.value, items))
	}

	/** The last target and pattern of the user's move to Nextcloud. */
	function restoreRemembered() {
		if (context.user === null) {
			return
		}
		try {
			const stored: unknown = JSON.parse(readStored(context.storage, REMEMBERED + context.user) ?? 'null')
			if (typeof stored === 'object' && stored !== null && 'target' in stored && typeof stored.target === 'string' && 'template' in stored && typeof stored.template === 'string') {
				target.value = stored.target
				const known = COPY_PATTERNS.find(({ template }) => template === stored.template)
				pattern.value = known?.id ?? 'custom'
				custom.value = stored.template
			}
		} catch (error) {
			logger.warn('Dropped the remembered target of the copy', { error })
		}
	}

	/** Keeps the target and pattern for the next move to Nextcloud (IMMICH-008.3). */
	function remember() {
		if (context.user !== null) {
			writeStored(context.storage, REMEMBERED + context.user, JSON.stringify({ target: target.value, template: templateText.value }))
		}
	}

	return {
		open,
		step,
		loading,
		failed,
		checking,
		target,
		pickerOpen,
		event,
		pattern,
		custom,
		keepEventTogether,
		motion,
		rejects,
		writable,
		view,
		templateText,
		parsed,
		sources,
		plan,
		counts,
		landing,
		waitsFor,
		shown,
		listFolders: context.listFolders,
		start,
		toNames,
		choose,
		copyAgain,
		copy,
		choiceOf: (key: string) => choices.value.get(key) ?? 'suffix',
		back: () => {
			step.value = step.value === 'confirm' ? 'names' : 'destination'
		},
		toConfirm: () => {
			step.value = 'confirm'
		},
		close: () => {
			open.value = false
		},
		chooseTarget: (path: string) => {
			target.value = path.startsWith('/') ? path : `/${path}`
			pickerOpen.value = false
		},
	}
}

/** The bytes in base64. */
function base64(bytes: Uint8Array): string {
	let binary = ''
	for (const byte of bytes) {
		binary += String.fromCharCode(byte)
	}
	return btoa(binary)
}

/** The copy dialog of the app. */
export type ImmichCopyFlow = ReturnType<typeof useImmichCopyFlow>
