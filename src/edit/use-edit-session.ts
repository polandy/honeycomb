// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../logic/edit/schema.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditStep } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { EditContext } from './edit-context.ts'
import type { EditSource } from './edit-source.ts'
import type { PhotoTier } from './photo-source.ts'

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { auto } from '../logic/edit/auto.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { normalOrientation } from '../logic/orientation.ts'
import { editStep } from '../logic/undo.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'
import { writeEdits } from './edit-save.ts'
import { openEditNotSavedText, photoNotLoadedText, unavailableText } from './edit-text.ts'
import { PHOTO_TIER, releaseSource } from './photo-source.ts'
import { RENDERED, useSessionState } from './session-state.ts'
import { EditingUnavailableError } from './webgl-support.ts'

type Close = () => void
/** Work on the saved edit before the screen goes on; false keeps it on its photo. */
type Carry = () => Promise<boolean>

/** Where an open edit is: loading, ready to change, saving, or without the browser's or the photo's part. */
export const EDIT_PHASE = { LOADING: 'loading', READY: 'ready', SAVING: 'saving', UNAVAILABLE: 'unavailable', FAILED: 'failed' } as const
type Phase = typeof EDIT_PHASE[keyof typeof EDIT_PHASE]

/** What an open edit works on and tells. */
interface EditSessionDeps {
	readonly context: EditContext
	/** The shown picture; the session follows it. */
	readonly picture: () => Picture<ListingEntry>
	/** Shows the picture that many places on; null where there is none. */
	readonly next: (offset: number) => (() => void) | null
	/** Hears a save with its step for the cull's undo, and whether the user steps on. */
	readonly saved: (step: EditStep, stepped: boolean) => void
	/** Says a message, with *Undo* where it is given, until the returned function closes it. */
	readonly say: (text: string, undo?: () => void) => Close
	readonly sayError: (text: string) => Close
}

const NO_MESSAGE: Close = () => undefined
// Synchronous, so no control acts on the picture before.
const FOLLOW_AT_ONCE = { immediate: true, flush: 'sync' } as const
const EMPTY: EditSettings = { values: {}, grayscale: false, crop: null }

/** One open edit of the shown picture: loads its pixels and its saved edit, saves, cancels and steps on (EDIT-004). */
export function useEditSession({ context, picture, next, saved, say, sayError }: EditSessionDeps) {
	const phase = ref<Phase>(EDIT_PHASE.LOADING)
	const isAvailable = ref(true)
	const problem = shallowRef<string | null>(null)
	const source = shallowRef<EditSource | null>(null)
	/** The orientation the pixels were loaded in; a turn in Edit shows without loading them again. */
	const loadedOrientation = ref(normalOrientation())
	const isSharpening = ref(false)
	/** The edit the sidecars hold. */
	const stored = shallowRef<EditWrite | null>(null)
	/** Counts the openings, so an answer for a picture no longer shown is dropped. */
	let opening = 0
	let saveFailed = false
	/** What the failed saves since the last good one did to the sidecars. */
	let traces: readonly SidecarTrace[] = []
	/** The save that runs. */
	let running: Promise<boolean> | null = null
	let closeAuto = NO_MESSAGE
	let closeError = NO_MESSAGE

	const state = computed<Phase>(() => (!isAvailable.value && phase.value !== EDIT_PHASE.SAVING ? EDIT_PHASE.UNAVAILABLE : phase.value))
	const session = useSessionState({
		accepts: () => state.value === EDIT_PHASE.READY,
		autoOf: (settings) => (source.value === null ? null : auto(context.painter.measure(source.value, { ...settings, crop: reorientedCrop(settings.crop, session.orientation.value, loadedOrientation.value) }), settings)),
		onChange: () => {
			closeAuto()
			closeAuto = NO_MESSAGE
		},
		onAuto: (moved) => {
			closeAuto = say(t('honeycomb', 'Auto set the Light and Colour sliders'), moved ? session.undo : undefined)
		},
	})

	/** Shows other pixels and frees those before. */
	function show(pixels: EditSource | null) {
		const before = source.value
		source.value = pixels
		if (before !== null) {
			releaseSource(before)
		}
	}

	/** The pixels of a tier, or null when they arrive after the picture was left. */
	async function sourceFor(shown: Picture<ListingEntry>, tier: PhotoTier, orientation: number, opened: number): Promise<EditSource | null> {
		const pixels = await context.photos.load(shown, context.photos.urlOf(shown, tier), orientation)
		if (opened === opening) {
			return pixels
		}
		releaseSource(pixels)
		return null
	}

	/** Ends the opening with why it failed. */
	function fail(text: string, as: typeof EDIT_PHASE.FAILED | typeof EDIT_PHASE.UNAVAILABLE = EDIT_PHASE.FAILED) {
		phase.value = as
		problem.value = text
	}

	/** Opens the edit of the shown picture: the small preview first, then the loupe's. */
	async function open() {
		opening += 1
		const opened = opening
		const shown = picture()
		closeAuto()
		closeError()
		saveFailed = false
		traces = []
		phase.value = EDIT_PHASE.LOADING
		problem.value = null
		isSharpening.value = false
		stored.value = null
		show(null)
		session.open(EMPTY)
		try {
			const orientation = context.photos.orientationOf(shown)
			const [answer, preview] = await Promise.all([context.read(shown), sourceFor(shown, PHOTO_TIER.PREVIEW, orientation, opened)])
			if (preview === null) {
				return
			}
			if (opened !== opening || 'failed' in answer) {
				releaseSource(preview)
				if (opened === opening && 'failed' in answer) {
					fail(sidecarFailureReason(answer.failed))
				}
				return
			}
			stored.value = answer.edit
			session.open(answer.edit.settings ?? EMPTY, answer.edit.source, answer.edit.orientation)
			loadedOrientation.value = orientation
			show(preview)
			phase.value = EDIT_PHASE.READY
			await sharpen(shown, orientation, opened)
		} catch (error) {
			logger.warn('Could not open the photo to edit', { error })
			if (opened === opening) {
				if (error instanceof EditingUnavailableError) {
					fail(unavailableText(), EDIT_PHASE.UNAVAILABLE)
				} else {
					fail(photoNotLoadedText())
				}
			}
		}
	}

	const start = () => fireAndLog(open(), 'open the photo to edit')

	/** Swaps the loupe's preview in; without it the small one stays. */
	async function sharpen(shown: Picture<ListingEntry>, orientation: number, opened: number) {
		isSharpening.value = true
		try {
			const sharp = await sourceFor(shown, PHOTO_TIER.LOUPE, orientation, opened)
			if (sharp !== null && context.painter.accepts(sharp)) {
				show(sharp)
			} else if (sharp !== null) {
				releaseSource(sharp)
				logger.warn('This device cannot take the sharp preview to edit; the small one stays')
			}
		} catch (error) {
			logger.warn('Could not load the sharp preview to edit; the small one stays', { error })
		} finally {
			if (opened === opening) {
				isSharpening.value = false
			}
		}
	}

	/** Writes a change; true when nothing is left to save. */
	async function write(stepped: boolean): Promise<boolean> {
		session.gestureEnd()
		const before = stored.value
		if (before === null || !session.dirty.value) {
			return true
		}
		const shown = picture()
		const settings = session.settings.value
		const orientation = session.orientation.value
		const after: EditWrite = { ...before, settings: isNeutral(settings, before.source) ? null : settings, orientation }
		closeAuto()
		closeError()
		closeError = NO_MESSAGE
		phase.value = EDIT_PHASE.SAVING
		context.edits.put(shown, after)
		const { failed, traces: own } = await writeEdits(context.write, [{ picture: shown, edit: after, ...(orientation === before.orientation ? {} : { orientation }) }])
		traces = [...traces, ...(own.get(shown) ?? [])]
		phase.value = EDIT_PHASE.READY
		if (failed.length > 0) {
			saveFailed = true
			context.edits.takeBack(shown, after)
			closeError = sayError(openEditNotSavedText(failed))
			return false
		}
		saveFailed = false
		stored.value = after
		session.open(settings, after.source, orientation)
		context.edits.keep(shown, after)
		const step = editStep([{ picture: shown, before, after, traces }])
		traces = []
		saved(step, stepped)
		return true
	}

	/** Runs the work that hands the saved edit on, with the controls blocked as during a save. */
	async function handOn(carry: Carry): Promise<boolean> {
		phase.value = EDIT_PHASE.SAVING
		try {
			return await carry()
		} finally {
			phase.value = EDIT_PHASE.READY
		}
	}

	/** Saves, then hands the edit on where asked; while that runs, answers with it instead of writing twice. */
	function saveAs(stepped: boolean, carry?: Carry): Promise<boolean> {
		running ??= write(stepped).then((isSaved) => (isSaved && carry !== undefined ? handOn(carry) : isSaved)).finally(() => {
			running = null
		})
		return running
	}

	/** Discards the changes; after a failed save the sidecars are read again, as one of a pair may hold the new edit. */
	function cancel() {
		closeAuto()
		closeError()
		session.discard()
		if (saveFailed) {
			saveFailed = false
			fireAndLog(context.edits.reload(picture()), 'read the saved edit again')
		}
	}

	/** Saves, runs `carry` on the saved edit, then shows the picture that many places on; does nothing for the open one, stays where there is none or the save failed (EDIT-004.11). */
	async function step(offset: number, carry?: Carry): Promise<void> {
		if (offset !== 0 && next(offset) !== null && await saveAs(true, carry)) {
			next(offset)?.()
		}
	}

	/** Says a message until the edit changes, as its *Undo* would drop the change. */
	function sayUntilChange(text: string, undo?: () => void) {
		closeAuto()
		closeAuto = say(text, undo)
	}

	/** Loads the edit again once the work on its sidecars is done, with the controls blocked meanwhile. */
	async function reopenAfter(work: Promise<void>): Promise<void> {
		opening += 1
		const opened = opening
		phase.value = EDIT_PHASE.LOADING
		await work
		if (opened === opening) {
			await open()
		}
	}

	watch(() => imageMember(picture()).fileId, start, FOLLOW_AT_ONCE)
	onScopeDispose(() => {
		opening += 1
		closeAuto()
		closeError()
		show(null)
	})

	return {
		session,
		source: computed(() => source.value),
		state,
		/** Why the edit cannot run, in the user's words; null while it can. */
		problem: computed(() => (state.value === EDIT_PHASE.UNAVAILABLE ? unavailableText() : problem.value)),
		/** The edit as a save would write it, null before it is read. */
		edit: computed<EditWrite | null>(() => (stored.value === null ? null : { ...stored.value, settings: session.settings.value, orientation: session.orientation.value })),
		/** The orientation the pixels lie in, which a turn since then does not change. */
		loadedOrientation: computed(() => loadedOrientation.value),
		/** The orientation a save would write, null while the edit does not turn the photo. */
		turnedTo: computed(() => (stored.value === null || stored.value.orientation === session.orientation.value ? null : session.orientation.value)),
		/** The kind of pixels the settings work on. */
		facts: computed<SourceFacts>(() => stored.value?.source ?? RENDERED),
		/** Whether no pixels load and no save runs. */
		settled: computed(() => phase.value !== EDIT_PHASE.LOADING && phase.value !== EDIT_PHASE.SAVING && !isSharpening.value),
		/** Saves; `staying` where the edit stays open, so its step has no *Undo* that would change it underneath. */
		save: (staying = false) => saveAs(staying),
		cancel,
		step,
		sayUntilChange,
		reopenAfter,
		/** Loads the photo again after a failure. */
		retry: start,
		/** Tells whether the browser can draw: it may take the context away and give it back (EDIT-002.12). */
		setAvailable: (available: boolean) => void (isAvailable.value = available),
	}
}
