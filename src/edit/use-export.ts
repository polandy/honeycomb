// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { EditContext } from './edit-context.ts'

import { computed, onScopeDispose, reactive, ref, shallowRef } from 'vue'
import { startBlobDownload } from '../download/blob-download.ts'
import { downloadFailedText } from '../download/download-text.ts'
import { withMetadata } from '../logic/edit/export-metadata.ts'
import { defaultExportName } from '../logic/edit/export-name.ts'
import { EXPORT_QUALITIES, exportSize, offeredSizes } from '../logic/edit/export-size.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { isNeutral, neutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { INSTANT_LIMIT_MS } from '../shared/feedback.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { JPEG_TYPE } from './canvas-scale.ts'
import { sizeOfPixels } from './edit-source.ts'
import { ExportRenderError, renderExport } from './export-render.ts'
import { loadExportSource } from './export-source.ts'
import { editNotReadText, EXPORT_ENDING, exportFailureText, exportStartedText, nameProblemText } from './export-text.ts'
import { releaseSource } from './photo-source.ts'
import { RENDERED } from './session-state.ts'

/** Where an export is. */
export const EXPORT_STATE = { CLOSED: 'closed', LOADING: 'loading', RENDERING: 'rendering', READY: 'ready', SAVING: 'saving', FAILED: 'failed' } as const
type ExportState = typeof EXPORT_STATE[keyof typeof EXPORT_STATE]

/** The choices of the dialog. */
interface ExportOptions {
	/** The name without its fixed ending. */
	readonly name: string
	readonly size: ReturnType<typeof offeredSizes>[number]['id']
	readonly quality: keyof typeof EXPORT_QUALITIES
	readonly removeLocation: boolean
}

type LoadedSource = Awaited<ReturnType<typeof loadExportSource>>

/** What an export needs; a test replaces the load, the render and the download. */
interface ExportDeps {
	readonly context: EditContext
	readonly say: (text: string) => void
	readonly loadSource?: typeof loadExportSource
	readonly render?: typeof renderExport
	readonly download?: (bytes: Uint8Array, name: string) => void
	readonly schedule?: Schedule
}

/** One rendered copy without its metadata, and what it was rendered for. */
interface Rendered {
	readonly bytes: Uint8Array
	readonly size: Size
}

/** The qualities from the best to the smallest file. */
export const QUALITIES = Object.keys(EXPORT_QUALITIES) as (keyof typeof EXPORT_QUALITIES)[] // cast: the keys of the constant itself
const MIDDLE_QUALITY = QUALITIES[1]!
const DEFAULTS = { size: 'original', quality: MIDDLE_QUALITY, removeLocation: false } as const
const NO_EDIT = neutral(RENDERED)
/** Stands in for the limit until it is measured. */
const NO_LIMIT = Infinity

/** The export of one photo at a time: loads its largest picture, renders the copy for the chosen options and hands it over (EDIT-008). */
export function useExport({ context, say, loadSource = loadExportSource, render = renderExport, download = (bytes, name) => startBlobDownload(bytes, name, JPEG_TYPE), schedule = browserSchedule }: ExportDeps) {
	const picture = shallowRef<Picture<ListingEntry> | null>(null)
	const state = ref<ExportState>(EXPORT_STATE.CLOSED)
	const problem = ref<string | null>(null)
	const isSlow = ref(false)
	const progress = shallowRef<{ readonly loaded: number, readonly total: number } | null>(null)
	const options = reactive<{ -readonly [K in keyof ExportOptions]: ExportOptions[K] }>({ name: '', ...DEFAULTS })
	const edit = shallowRef<EditWrite | null>(null)
	const limit = ref(NO_LIMIT)
	const loaded = shallowRef<LoadedSource | null>(null)
	const copy = shallowRef<Uint8Array | null>(null)
	/** The last render, whose metadata another choice for the location changes. */
	let rendered: Rendered | null = null
	/** Counts the loads, so an answer for one that was left is dropped. */
	let attempt = 0
	let isRendering = false
	let stopLoad = new AbortController()
	let stopWaiting = (): void => undefined

	const hasEdit = computed(() => (edit.value !== null ? edit.value.settings !== null && !isNeutral(edit.value.settings, edit.value.source) : picture.value !== null && context.edits.isEdited(picture.value)))
	const settings = computed(() => edit.value?.settings ?? NO_EDIT)

	/** The size of the turned photo in the crop's pixels, null before the edit is read. */
	const whole = computed(() => (edit.value === null ? null : orientedSize(edit.value.size, edit.value.orientation)))
	/** The pixels the copy starts from; before they are there, those a JPEG lists. */
	const pixels = computed<Size | null>(() => {
		if (loaded.value !== null) {
			return sizeOfPixels(loaded.value.source.pixels)
		}
		const member = picture.value === null ? null : imageMember(picture.value)
		return whole.value === null || member?.mime !== JPEG_TYPE || member.width === null || member.height === null ? null : exportSize(whole.value, null, null, limit.value)
	})
	const sizes = computed(() => {
		if (pixels.value === null || whole.value === null) {
			return [{ id: DEFAULTS.size, size: null }]
		}
		const { crop } = settings.value
		const [x, y] = [pixels.value.width / whole.value.width, pixels.value.height / whole.value.height]
		return offeredSizes(pixels.value, crop === null ? null : { ...crop, w: crop.w * x, h: crop.h * y }, limit.value)
	})
	const chosen = computed(() => sizes.value.find(({ id }) => id === options.size) ?? sizes.value[0]!)

	/** Goes to a step that takes time, which shows once it is longer than an instant (APP-005). */
	function wait(step: typeof EXPORT_STATE.LOADING | typeof EXPORT_STATE.RENDERING) {
		stopWaiting()
		state.value = step
		problem.value = null
		isSlow.value = false
		copy.value = null
		stopWaiting = schedule(() => (isSlow.value = true), INSTANT_LIMIT_MS)
	}

	/** Ends a step. */
	function settle(as: typeof EXPORT_STATE.READY | typeof EXPORT_STATE.FAILED | typeof EXPORT_STATE.CLOSED, text: string | null = null) {
		stopWaiting()
		isSlow.value = false
		state.value = as
		problem.value = text
	}

	/** Frees the picture and the copy. */
	function drop() {
		if (loaded.value !== null) {
			releaseSource(loaded.value.source)
		}
		loaded.value = null
		copy.value = null
		rendered = null
		progress.value = null
	}

	/** Shows why there is no copy; only another size may help a render that failed, so the picture stays for it. */
	function fail(error: unknown) {
		logger.warn('Could not export the photo', { error })
		if (!(error instanceof ExportRenderError)) {
			drop()
		}
		settle(EXPORT_STATE.FAILED, exportFailureText(error))
	}

	/** Adds the original's metadata to the render, which fails for a broken original (EDIT-008.9). */
	function finish({ bytes, size }: Rendered) {
		copy.value = withMetadata(bytes, loaded.value!.original, { size, removeLocation: options.removeLocation })
		settle(EXPORT_STATE.READY)
	}

	/** Renders until the copy is the one the options ask for; one render at a time. */
	async function renderCopy(own: number) {
		if (isRendering) {
			return
		}
		isRendering = true
		try {
			for (;;) {
				const [{ size }, quality] = [chosen.value, options.quality]
				const isWanted = () => chosen.value.size?.width === size?.width && chosen.value.size?.height === size?.height && options.quality === quality
				try {
					const bytes = await render(loaded.value!.source, settings.value, size!, EXPORT_QUALITIES[quality])
					if (own !== attempt) {
						return
					}
					if (isWanted()) {
						rendered = { bytes, size: size! }
						finish(rendered)
						return
					}
				} catch (error) {
					if (own !== attempt) {
						return
					}
					if (isWanted()) {
						fail(error)
						return
					}
				}
			}
		} finally {
			if (own === attempt) {
				isRendering = false
			}
		}
	}

	/** Reads the saved edit and loads the photo, then renders. */
	async function load(shown: Picture<ListingEntry>) {
		attempt += 1
		const own = attempt
		isRendering = false
		stopLoad = new AbortController()
		wait(EXPORT_STATE.LOADING)
		try {
			await context.app.flushWrites()
			const answer = await context.read(shown)
			if (own !== attempt) {
				return
			}
			if ('failed' in answer) {
				settle(EXPORT_STATE.FAILED, editNotReadText(answer.failed))
				return
			}
			const isNamed = options.name !== defaultExportName(shown.baseName, hasEdit.value)
			edit.value = answer.edit
			if (!isNamed) {
				options.name = defaultExportName(shown.baseName, hasEdit.value)
			}
			limit.value = context.canvasLimit()
			const { signal } = stopLoad
			const source = await loadSource(shown, {
				photos: context.photos,
				limit: limit.value,
				signal,
				onProgress: (bytes, total) => {
					if (own === attempt) {
						progress.value = total === null ? null : { loaded: bytes, total }
					}
				},
			})
			if (own !== attempt) {
				releaseSource(source.source)
				return
			}
			loaded.value = source
			options.size = chosen.value.id
			wait(EXPORT_STATE.RENDERING)
			await renderCopy(own)
		} catch (error) {
			if (own === attempt) {
				fail(error)
			}
		}
	}

	/** Closes the dialog; what still runs ends without a download. */
	function close() {
		attempt += 1
		stopLoad.abort()
		drop()
		edit.value = null
		picture.value = null
		settle(EXPORT_STATE.CLOSED)
	}

	onScopeDispose(close)

	return {
		/** The photo the dialog exports, null while it is closed. */
		picture,
		state,
		/** The choices; `set` changes them. */
		options,
		sizes,
		hasEdit,
		/** Why a size is missing, null while each can be made. */
		unavailable: computed<string | null>(() => null),
		/** What is written: the pixels as soon as they are known, the bytes once it is rendered (EDIT-008.3). */
		summary: computed(() => ({ size: chosen.value.size, bytes: copy.value?.length ?? null })),
		/** Why there is no copy, null while there may be one. */
		problem,
		nameProblem: computed(() => nameProblemText(options.name)),
		/** Whether the running step takes longer than an instant. */
		isSlow,
		/** How much of the original has come, null while its size is not known. */
		progress,
		/** Opens the dialog on a photo with the defaults; does nothing while it is open. */
		open: (shown: Picture<ListingEntry>) => {
			if (state.value === EXPORT_STATE.CLOSED) {
				picture.value = shown
				Object.assign(options, { ...DEFAULTS, name: defaultExportName(shown.baseName, hasEdit.value) })
				fireAndLog(load(shown), 'load the photo to export')
			}
		},
		/** Changes choices and renders again where they change the picture. */
		set: (change: Partial<ExportOptions>) => {
			Object.assign(options, change)
			if (loaded.value === null) {
				return
			}
			if (change.size !== undefined || change.quality !== undefined) {
				wait(EXPORT_STATE.RENDERING)
				fireAndLog(renderCopy(attempt), 'render the copy')
			} else if (change.removeLocation !== undefined && rendered !== null && state.value === EXPORT_STATE.READY) {
				try {
					finish(rendered)
				} catch (error) {
					fail(error)
				}
			}
		},
		/** Tries again after a failure, with the choices as they are. */
		retry: () => {
			const shown = picture.value
			if (shown !== null && state.value === EXPORT_STATE.FAILED) {
				drop()
				fireAndLog(load(shown), 'load the photo to export again')
			}
		},
		/** Starts the download, says so and closes the dialog (EDIT-008.13). */
		run: () => {
			const name = options.name + EXPORT_ENDING
			if (state.value !== EXPORT_STATE.READY || copy.value === null || nameProblemText(options.name) !== null) {
				return
			}
			state.value = EXPORT_STATE.SAVING
			try {
				download(copy.value, name)
			} catch (error) {
				logger.warn('Could not start the download of the copy', { error })
				settle(EXPORT_STATE.FAILED, downloadFailedText())
				return
			}
			close()
			say(exportStartedText(name))
		},
		close,
	}
}
