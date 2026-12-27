// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyJob, CopyProbe, CopyStart } from '../api/index.ts'
import type { CopyConflict, CopyRequestPicture, CopyWhat } from '../logic/copy-plan.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Settings } from '../logic/settings.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { CopyJobState } from './copy-job.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { COPY_RESULT, CopyRefusedError } from '../api/index.ts'
import { COPY_CONFLICT, COPY_WHAT, copyConflicts, copyIsBig, copyRequest, planCopy, retryPictures } from '../logic/copy-plan.ts'
import { isOutsideLibrary } from '../logic/library-roots.ts'
import { inViewOrder } from '../logic/move-candidates.ts'
import { addRecent, targetChips, toggleFavourite as toggled } from '../logic/move-targets.ts'
import { FlagsStillSavingError } from '../logic/timed-request.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { COPY_FOLLOW_FAILED, COPY_RETRY_FAILED } from './copy-job.ts'
import { copyRefusedText, copyRunsText, copyWaitsText } from './copy-text.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** Where the dialog's folder tree starts: the library's folders, or every folder of the user's files. */
export const COPY_SCOPE = { LIBRARY: 'library', ALL: 'all' } as const
export type CopyScope = (typeof COPY_SCOPE)[keyof typeof COPY_SCOPE]

/** What the copy dialog reads and changes. */
export interface CopyFlowContext {
	readonly view: () => Pictures
	readonly settings: () => Settings
	readonly updateSettings: (patch: Partial<Settings>) => void
	readonly probe: (target: string, what: CopyWhat, pictures: readonly CopyRequestPicture[]) => Promise<CopyProbe>
	readonly start: (start: CopyStart) => Promise<CopyJob>
	readonly job: Pick<CopyJobState, 'active' | 'follow'>
	readonly toast: (message: string, action?: ToastAction | null) => void
	readonly error: (message: string) => void
	/** Writes the waiting sidecars and waits for every write in flight (XMP-003.30). */
	readonly flush: () => Promise<void>
	/** The picture with its sidecars as honeycomb last saved them since the listing (MOVE-006.39). */
	readonly current: (picture: Picture<ListingEntry>) => Picture<ListingEntry>
}

/** The ids of the files of the photos that failed in a job. */
function failedIds(job: CopyJob): Set<number> {
	return new Set(job.photos.filter((photo) => photo.result === COPY_RESULT.FAILED).flatMap((photo) => photo.files.map((file) => file.fileId)))
}

/** The copy dialog: the destination, what to copy, the start and the retry of failed photos (MOVE-006.26 to .36). */
export function useCopyFlow(context: CopyFlowContext) {
	const pictures = shallowRef<Pictures | null>(null)
	const latest = shallowRef<Pictures>([])
	const step = ref<1 | 2>(1)
	const scope = ref<CopyScope>(COPY_SCOPE.LIBRARY)
	const target = ref<string | null>(null)
	const what = ref<CopyWhat>(COPY_WHAT.WHOLE)
	const conflict = ref<CopyConflict>(COPY_CONFLICT.SUFFIX)
	const permanent = ref(false)
	const probe = shallowRef<CopyProbe | null>(null)
	const probing = ref(false)
	const busy = ref(false)
	let probes = 0

	/** Says why the server refused or failed, in the user's words. */
	function refused(error: unknown) {
		context.error(error instanceof FlagsStillSavingError ? copyWaitsText() : copyRefusedText(error instanceof CopyRefusedError ? error : new CopyRefusedError('')))
	}

	/** Takes in honeycomb's sidecar saves since the listing; the dialog keeps the pictures it opened on (MOVE-006.39). */
	function refresh() {
		latest.value = (pictures.value ?? []).map((picture) => context.current(picture))
	}

	const plan = computed(() => planCopy(latest.value, what.value))
	const roots = computed(() => context.settings().libraryRoots)
	const conflicts = computed(() => copyConflicts(plan.value, probe.value?.existing ?? []))
	const chips = computed(() => targetChips(context.settings().moveFavourites, context.settings().moveRecent))
	const favourite = computed(() => target.value !== null && context.settings().moveFavourites.includes(target.value))
	/** Whether the target is in the library; with no root set every folder is. */
	const inLibrary = computed(() => target.value !== null && !isOutsideLibrary(roots.value, target.value))
	const readOnly = computed(() => probe.value !== null && !probe.value.writable)
	const noRoom = computed(() => probe.value !== null && probe.value.writable && !probe.value.fits)
	/** How many of the photos their share keeps from being copied (MOVE-006.37). */
	const notPermitted = computed(() => probe.value?.notPermitted ?? 0)
	const ready = computed(() => target.value !== null && plan.value.sent.length > notPermitted.value && probe.value !== null && probe.value.writable && probe.value.fits && !probing.value && !busy.value)

	/** Asks the server about the target for the choice; the newest question wins. */
	async function ask() {
		const asked = target.value
		if (asked === null || plan.value.sent.length === 0) {
			probe.value = null
			return
		}
		const id = ++probes
		probing.value = true
		probe.value = null
		try {
			const answer = await context.probe(asked, what.value, copyRequest(plan.value))
			if (id === probes) {
				probe.value = answer
			}
		} catch (error) {
			logger.error('Could not probe the copy target', { error })
			if (id === probes) {
				refused(error)
				target.value = null
			}
		} finally {
			if (id === probes) {
				probing.value = false
			}
		}
	}

	watch([target, what], () => {
		fireAndLog(ask(), 'Could not ask about the copy target')
	})

	/** Opens the dialog on the pictures in view order. */
	function open(chosen: Pictures) {
		if (chosen.length === 0) {
			return
		}
		if (context.job.active.value) {
			context.toast(copyRunsText())
			return
		}
		pictures.value = inViewOrder(chosen, context.view())
		refresh()
		step.value = 1
		what.value = COPY_WHAT.WHOLE
		conflict.value = COPY_CONFLICT.SUFFIX
		permanent.value = false
		probes++
		probe.value = null
		probing.value = false
		scope.value = roots.value.length > 0 ? COPY_SCOPE.LIBRARY : COPY_SCOPE.ALL
		target.value = null
		const recent = context.settings().moveRecent[0]
		if (recent !== undefined) {
			choose(recent)
		}
	}

	/** Makes the folder the target and the scope that shows it. */
	function choose(path: string) {
		target.value = path
		if (!isOutsideLibrary(roots.value, path)) {
			return
		}
		scope.value = COPY_SCOPE.ALL
	}

	/** Starts the job; a small copy keeps the button busy until the job ends, a big one closes the dialog at once (MOVE-006.31, .32). */
	async function confirm() {
		if (!ready.value) {
			return
		}
		busy.value = true
		const to = target.value!
		try {
			await context.flush()
			refresh()
			const big = copyIsBig(plan.value.files)
			const job = await context.start({ target: to, what: what.value, conflict: conflict.value, permanent: permanent.value, pictures: copyRequest(plan.value) })
			context.updateSettings({ moveRecent: addRecent(context.settings().moveRecent, to) })
			if (big) {
				close()
				fireAndLog(context.job.follow(job, { quiet: false }), COPY_FOLLOW_FAILED)
			} else {
				await context.job.follow(job, { quiet: true })
				close()
			}
		} catch (error) {
			logger.error('Could not copy the photos', { error })
			refused(error)
		} finally {
			busy.value = false
		}
	}

	/** Copies the failed photos of an ended job again, in a new job of the same target and rule (MOVE-006.34). */
	async function retry(ended: CopyJob) {
		const failed = retryPictures(context.view(), failedIds(ended))
		if (planCopy(failed, ended.what).sent.length === 0) {
			return
		}
		try {
			await context.flush()
			const again = planCopy(failed.map((picture) => context.current(picture)), ended.what)
			const job = await context.start({ target: ended.target, what: ended.what, conflict: ended.conflict, permanent: false, pictures: copyRequest(again) })
			fireAndLog(context.job.follow(job, { quiet: false }), COPY_FOLLOW_FAILED)
		} catch (error) {
			logger.error(COPY_RETRY_FAILED, { error })
			refused(error)
		}
	}

	/** Closes the dialog. */
	function close() {
		pictures.value = null
		refresh()
		probes++
		probing.value = false
	}

	return {
		pictures,
		step,
		scope,
		target,
		what,
		conflict,
		permanent,
		probe,
		probing,
		busy,
		plan,
		conflicts,
		chips,
		favourite,
		inLibrary,
		readOnly,
		noRoom,
		notPermitted,
		ready,
		open,
		choose,
		confirm,
		retry,
		close,
		/** Why a copy cannot start now: one runs already. */
		blocked: computed(() => (context.job.active.value ? copyRunsText() : null)),
		/** Whether the failed photos of the job are all in the open listing, so a retry can send them. */
		retryable: (ended: CopyJob) => {
			const failed = failedIds(ended)
			return failed.size > 0 && retryPictures(context.view(), failed).length > 0
		},
		chooseKey: (key: number) => {
			const chip = chips.value[key - 1]
			if (chip !== undefined) {
				choose(chip.path)
			}
		},
		next: () => {
			step.value = 2
		},
		back: () => {
			step.value = 1
		},
		toggleFavourite: () => {
			context.updateSettings({ moveFavourites: toggled(context.settings().moveFavourites, target.value!) })
		},
		/** Opens the dialog on the pictures chosen, else on the focused tile. */
		openShown: (chosen: Pictures, focused: () => number, loupe: Picture<ListingEntry> | null = null) => {
			const shown = loupe ?? context.view()[focused()]
			open(loupe === null && chosen.length > 0 ? chosen : [shown].filter((each) => each !== undefined))
		},
	}
}

/** The copy dialog's flow. */
export type CopyFlow = ReturnType<typeof useCopyFlow>
