// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InjectionKey, Ref, ShallowRef } from 'vue'
import type { listEntries as apiListEntries, Folder } from '../api/index.ts'
import type { Settled } from '../cull/cull-history.ts'
import type { Listing } from '../logic/cull.ts'
import type { RenderLimit } from '../logic/edit/export-size.ts'
import type { KeymapGroup } from '../logic/hotkeys.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { LoadQueue } from '../logic/load-queue.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { SidecarFailure, SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { EditChange, EditStep } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { Reversal, SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { InfoOverlayFlow } from '../loupe/use-info-overlay.ts'
import type { ViewStateApi } from '../settings/view-state-flow.ts'
import type { Jobs, StripJob } from '../shared/jobs.ts'
import type { ToastAction, useToast } from '../shared/toast.ts'
import type { TurnOf } from '../shared/turn-context.ts'
import type { FreshRead } from '../sidecars/edit-read.ts'
import type { useSidecarSync } from '../sidecars/sidecar-sync-run.ts'
import type { EditClipboard } from './edit-clipboard.ts'
import type { EditPainter } from './edit-painter.ts'
import type { LastExportFolder } from './export-folder.ts'
import type { ExportJob } from './export-job.ts'
import type { PasteJob } from './paste-job.ts'
import type { PhotoSources } from './photo-source.ts'
import type { PictureEdits } from './picture-edits.ts'
import type { ThumbService } from './thumb-service.ts'

import { inject, provide, shallowRef } from 'vue'
import { createFolder as apiCreateFolder } from '../api/index.ts'
import { KEYMAP } from '../logic/hotkeys.ts'
import { useInfoOverlay } from '../loupe/use-info-overlay.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { statusRegion } from '../shared/status-region.ts'
import { useCachedEdits } from './cached-edits.ts'
import { canvasLimit } from './canvas-limit.ts'
import { useEditClipboard } from './edit-clipboard.ts'
import { createEditPainter } from './edit-painter.ts'
import { lockPause, writeTakingBack } from './edit-save.ts'
import { notSavedText, notShownText, notTakenBack } from './edit-text.ts'
import { useLastExportFolder } from './export-folder.ts'
import { useExportJob } from './export-job.ts'
import { usePasteJob } from './paste-job.ts'
import { photoSources } from './photo-source.ts'
import { usePictureEdits } from './picture-edits.ts'
import { stepRuns } from './step-runs.ts'
import { stepTraces } from './step-traces.ts'
import { editText } from './take-back.ts'
import { createThumbService } from './thumb-service.ts'
import { createTileRenderer } from './tile-renderer.ts'

/** An edit to write to a picture's sidecars. */
export interface PictureEdit {
	readonly picture: Picture<ListingEntry>
	readonly edit: EditWrite
	/** The orientation written with it; absent where the edit did not turn the photo. */
	readonly orientation?: number
	/** What earlier saves did to the sidecars, to take back instead of writing the edit whole. */
	readonly takesBack?: readonly SidecarTrace[] | undefined
}

/** What a write of edits answers: the sidecars that failed, and what it did to each picture's sidecars, in order. */
export interface EditSaved {
	readonly failed: readonly SidecarFailure[]
	readonly traces: ReadonlyMap<Picture<ListingEntry>, readonly SidecarTrace[]>
}

/** The edit screen while it is open, for whoever leaves it. */
interface OpenEdit {
	/** Saves and closes it; false when the save failed and it stays. */
	finish(): Promise<boolean>
}

/** What the edit's dialogs need of the app: its pending writes, the stored view state and the folders to export into. */
interface EditAppSeams {
	readonly flushWrites: () => Promise<void>
	readonly viewState: ViewStateApi
	readonly listFolders: (path: string) => Promise<Folder[]>
	readonly listEntries: (...args: Parameters<typeof apiListEntries>) => Promise<Listing>
	readonly reloadFolder: () => void
	/** The user's pairing settings, by which a copy must not pair (EDIT-008.18). */
	readonly pairing: () => PairingSettings
	readonly createFolder?: typeof apiCreateFolder
}

/** What the editing takes from the app. */
interface EditSeams extends EditAppSeams {
	readonly sync: Pick<ReturnType<typeof useSidecarSync>, 'rows' | 'current' | 'writeEdit' | 'readEdit'>
	readonly toast: Pick<ReturnType<typeof useToast>, 'show' | 'showError'>
	readonly imageUrl: ImageUrlFor
	readonly turnOf: TurnOf
	/** Shows and writes the photo's orientation, as a turn in the loupe does (LOUPE-004.4). */
	readonly setOrientation: (picture: Picture<ListingEntry>, orientation: number, asRead?: boolean) => Promise<void>
	/** The page's image loads. */
	readonly loads: LoadQueue
	/** The background jobs, where the paste onto a selection and its export are listed (EDIT-006.12, EDIT-008.16). */
	readonly jobs: Pick<Jobs, 'register'>
	/** The wait before a locked sidecar is tried again; a test replaces it. */
	readonly pause?: EditContext['pause']
}

/** What the screens that show or change an edit share: App provides it once. */
export interface EditContext {
	/** The app's own part, for the dialogs of Edit. */
	readonly app: Required<EditAppSeams>
	/** The edits known per picture. */
	readonly edits: PictureEdits<Picture<ListingEntry>>
	readonly photos: PhotoSources
	readonly painter: EditPainter
	/** The longest edge this device renders, measured at the first call; throws an EditingUnavailableError without WebGL2. */
	readonly canvasLimit: () => RenderLimit
	/** The edited thumbnails of the grid and the filmstrip. */
	readonly thumbs: ThumbService
	/** The copied settings and the remembered selection. */
	readonly clipboard: EditClipboard
	/** The folder of the last export (EDIT-008.15). */
	readonly exportFolder: LastExportFolder
	/** What the info overlay shows over the photo, in the loupe and in Edit (EDIT-009). */
	readonly infoOverlay: InfoOverlayFlow
	/** The paste onto a selection. */
	readonly pasteJob: PasteJob
	/** The export of a selection (EDIT-008.16). */
	readonly exportJob: ExportJob
	/** The jobs above, each with its strip. */
	readonly strips: readonly (StripJob & Pick<PasteJob, 'job'>)[]
	/** Says once per page that this browser cannot show edits (EDIT-007.11). */
	sayNotShown(): void
	/** Says an error that stays until it is closed, for a dialog that is gone. */
	sayError(text: string, action?: ToastAction | null): void
	/** The saved edit of the picture, or why its sidecar cannot be read; `fresh` asks the server. */
	read(picture: Picture<ListingEntry>, fresh?: FreshRead): Promise<{ readonly edit: EditWrite, readonly foreign?: readonly string[] } | { readonly failed: SidecarFailureReason }>
	/** Writes the edits, each with its turn in one save per sidecar, and answers the sidecars that failed and what it did. */
	write(changes: readonly PictureEdit[], asRead?: boolean): Promise<EditSaved>
	/** How many writes run. */
	readonly pending: Readonly<Ref<number>>
	/** Resolves once no write runs. */
	flush(): Promise<void>
	/** Waits before a locked sidecar is tried again. */
	pause(): Promise<void>
	/** Writes a saved step's edits again, or those before it when `back` (EDIT-004.13); `settled` hears after each try whether every sidecar was written. */
	effect(step: EditStep, back: boolean, settled?: Settled): void
	/** The open edit screen, null while there is none. */
	readonly open: ShallowRef<OpenEdit | null>
	/** Saves and closes the open edit; null without one (EDIT-004.11). */
	finishOpen(): Promise<boolean> | null
}

/** The open edit screen, where its dialogs, tooltips and toasts belong. */
export const EDIT_SCREEN = '.edit-screen'

const EDIT_GROUP: KeymapGroup = 'edit'

/** The hidden keys with those of Edit, for a source that does not offer it (EDIT-004.2). */
export function withoutEditKeys(hidden: ReadonlySet<string>): ReadonlySet<string> {
	return new Set([...hidden, ...KEYMAP.filter(({ group }) => group === EDIT_GROUP).map(({ id }) => id)])
}

/** Where the screens below the app find the editing. */
export const EDIT_CONTEXT: InjectionKey<EditContext> = Symbol('honeycomb edit context')

/** What puts a saved change into effect again, or takes it back; it turns the photo only where the change did. */
function changeOf({ picture, before, after }: EditChange, back: boolean, takesBack: readonly SidecarTrace[] | undefined): PictureEdit {
	const edit = back ? before : after
	return { picture, edit, takesBack, ...(before.orientation === after.orientation ? {} : { orientation: edit.orientation }) }
}

/** The saves the write takes back, latest first; null for an edit to write whole. */
export function reversalsOf({ edit, orientation, takesBack }: PictureEdit): readonly Reversal[] | null {
	return takesBack === undefined ? null : [...takesBack].reverse().map((trace) => ({ trace, to: edit, turns: orientation !== undefined }))
}

/** Sets the editing up over the app's sidecar sync and provides it to every screen below. */
export function provideEditContext({ sync, toast, imageUrl, turnOf, setOrientation, loads, jobs, pause = lockPause, createFolder = apiCreateFolder, ...app }: EditSeams): EditContext {
	const photos = photoSources({ imageUrl, turnOf })
	const painter = createEditPainter()
	const pending = shallowRef(0)
	let isNotShownSaid = false
	const running = new Set<Promise<unknown>>()
	const traces = stepTraces()
	const runs = stepRuns()

	const read: EditContext['read'] = async (picture, fresh) => {
		const [size, orientation] = [await photos.sizeOf(picture), photos.orientationOf(picture)]
		const source = { kind: 'rendered' } as const
		const answer = await sync.readEdit(picture, size, source, orientation, fresh)
		return 'failed' in answer ? answer : { edit: { settings: answer.read.settings, size, source, orientation: answer.orientation ?? orientation }, foreign: answer.read.foreign }
	}
	const statedOf = useCachedEdits({ rows: () => sync.rows.value, current: sync.current, orientationOf: photos.orientationOf })
	const edits = usePictureEdits<Picture<ListingEntry>>({
		read: async (picture) => {
			try {
				const answer = await read(picture)
				return 'edit' in answer ? { ...answer.edit, foreign: answer.foreign ?? [] } : null
			} catch (error) {
				logger.warn('Could not read the edit; the loupe shows the photo without it', { error })
				return null
			}
		},
		statedOf,
	})

	/** Counts the work as a running write until it ends. */
	async function counted<T>(work: Promise<T>): Promise<T> {
		running.add(work)
		pending.value = running.size
		try {
			return await work
		} finally {
			running.delete(work)
			pending.value = running.size
		}
	}

	/** Writes the edits, each with its turn; a picture with nothing left to take back stays as it is (EDIT-004.13). */
	const send: EditContext['write'] = async (all, asRead) => {
		const changes = all.filter(({ takesBack }) => takesBack?.length !== 0)
		if (changes.length === 0) {
			return { failed: [], traces: new Map() }
		}
		const changeFor = new Map(changes.map((change) => [change.picture, change]))
		// Asked for before the edit and without a wait between, so one pass writes both.
		changes.forEach(({ picture, orientation }) => {
			if (orientation !== undefined) {
				fireAndLog(setOrientation(picture, orientation, asRead), 'write the turn of an edit')
			}
		})
		return sync.writeEdit([...changeFor.keys()], (picture) => changeFor.get(picture)!.edit, asRead, (picture) => reversalsOf(changeFor.get(picture)!))
	}
	/** The undos and redos that run. */
	const effects = new Set<Promise<unknown>>()
	/** Sends after the undos asked for before, which would else find the new edit and count as done (EDIT-004.22). */
	const write: EditContext['write'] = (changes, asRead) => counted(effects.size === 0 ? send(changes, asRead) : Promise.allSettled([...effects]).then(() => send(changes, asRead)))

	const flush: EditContext['flush'] = async () => {
		while (running.size > 0) {
			await Promise.allSettled([...running])
		}
	}

	/** Shows the edits of a step at once and writes them after the `earlier` writes, whose result it takes back, unless an undo of a newer edit failed among them; takes a failed one back and says why, with another try for those alone. */
	async function apply(step: EditStep, back: boolean, earlier: readonly Promise<unknown>[], again: (left: EditStep) => void): Promise<boolean> {
		const run = runs.begin(step, back)
		step.changes.forEach(({ picture, before, after }) => edits.put(picture, back ? before : after))
		await Promise.allSettled(earlier)
		if (run.isHeldBack()) {
			step.changes.forEach((change) => {
				edits.takeBack(change.picture, change.before)
				// Nothing undone, so a redo changes nothing either.
				traces.note(change, back, [], false)
			})
			run.end(false)
			return false
		}
		const changes = step.changes.map((change) => changeOf(change, back, traces.toTakeBack(change, back)))
		const { failed, traces: done } = await writeTakingBack(send, changes, pause)
		const failedPictures = new Set(failed.map(({ picture }) => picture))
		step.changes.forEach((change) => traces.note(change, back, done.get(change.picture) ?? [], !failedPictures.has(change.picture)))
		for (const { picture, edit } of changes) {
			if (failedPictures.has(picture)) {
				edits.takeBack(picture, edit)
				continue
			}
			edits.keep(picture, edit)
			// A setting written since stays, so the sidecars may state another edit.
			if ((statedOf(picture)?.text ?? null) !== editText(edit)) {
				fireAndLog(edits.reload(picture), 'read the edit an undo left')
			}
		}
		run.end(failed.length === 0)
		if (failed.length > 0 && run.isLatest()) {
			const { message, details } = back ? notTakenBack(failed) : { message: notSavedText(failed), details: [] }
			run.said(toast.showError(message, { label: t('honeycomb', 'Try again'), run: () => again({ ...step, changes: step.changes.filter(({ picture }) => failedPictures.has(picture)) }) }, details))
		}
		return failed.length === 0
	}

	const effect: EditContext['effect'] = (step, back, settled) => {
		const work = apply(step, back, [...running], (left) => effect(left, back, settled))
		effects.add(work)
		fireAndLog(counted(work).then(settled).finally(() => effects.delete(work)), 'write the edit of an undo step')
	}
	const pasteJob = usePasteJob({ context: { read, write, edits, flush, pending, pause }, announce: statusRegion.announce, say: toast.show })

	const base: Omit<EditContext, 'pasteJob' | 'exportJob' | 'strips'> = {
		app: { ...app, createFolder },
		edits,
		photos,
		painter,
		canvasLimit: canvasLimit(),
		thumbs: createThumbService({ photos, imageUrl, loads, renderThumb: createTileRenderer(painter) }),
		clipboard: useEditClipboard(app.viewState),
		exportFolder: useLastExportFolder(app.viewState),
		infoOverlay: useInfoOverlay({ viewState: app.viewState }),
		sayNotShown: () => {
			if (!isNotShownSaid) {
				isNotShownSaid = true
				toast.showError(notShownText())
			}
		},
		sayError: (text, action) => void toast.showError(text, action),
		read,
		write,
		pending,
		flush,
		pause,
		effect,
		open: shallowRef(null),
		finishOpen: () => base.open.value?.finish() ?? null,
	}
	const exportJob = useExportJob({ context: base, announce: statusRegion.announce, say: toast.show })
	const strips = [pasteJob, exportJob]
	strips.forEach(({ job }) => jobs.register(job))
	const context: EditContext = { ...base, pasteJob, exportJob, strips }
	provide(EDIT_CONTEXT, context)
	return context
}

/** The editing of the app; null on a page without it. */
export function useEditContext(): EditContext | null {
	return inject(EDIT_CONTEXT, null)
}
