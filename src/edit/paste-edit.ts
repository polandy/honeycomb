// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../logic/edit/schema.ts'
import type { EditState } from '../logic/edit/session.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { EditChange } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { SidecarTrace } from '../logic/xmp/edit-take-back.ts'
import type { FreshRead } from '../sidecars/edit-read.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { PasteContext } from './take-back.ts'

import { paste } from '../logic/edit/clipboard.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { isVideoEntry } from '../logic/video.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'
import { sidecarTargets } from '../logic/xmp/targets.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { NOTHING } from './session-state.ts'
import { CHANGED_MEANWHILE, formerEdit, isTurned, readSaved, saveEdit } from './take-back.ts'
import { FLIP_ID, orientationFrom, ROTATE_ID, turnParts } from './turn-parts.ts'

/** Why a paste leaves a picture as it is. */
const SKIP = { READ_ONLY: 'readOnly', VIDEO: 'video', NO_SIDECAR: 'noSidecar' } as const
export type SkipReason = typeof SKIP[keyof typeof SKIP]

/** A paste that failed: the edit before and the one it was writing, and whether that reached one of the sidecars. */
interface TriedPaste extends EditChange {
	readonly reached: boolean
}

/** What a paste did, each picture written, skipped or failed; those after a stop in none. */
export interface PasteResult {
	readonly written: readonly EditChange[]
	readonly skipped: readonly { readonly picture: Picture<SourceEntry>, readonly reason: SkipReason }[]
	readonly failed: readonly SidecarFailure[]
	/** The writes that failed, for another try and for undo. */
	readonly tried: readonly TriedPaste[]
	readonly stopped: boolean
}

/** What a paste works with. */
interface PasteDeps {
	readonly context: PasteContext
	readonly mayWrite: (picture: Picture<SourceEntry>) => boolean
	/** The failed writes this paste tries again. */
	readonly tried?: readonly TriedPaste[]
	/** Hears of every answered picture. */
	readonly onAnswer?: (result: PasteResult) => void
	/** Asked before each picture. */
	readonly isStopped?: () => boolean
}

/** What an undo takes back: also a pair of which only one sidecar was written. */
export function undoable({ written, tried }: Pick<PasteResult, 'written' | 'tried'>): readonly EditChange[] {
	return [...written, ...tried.filter(({ reached }) => reached)]
}

/** Why the picture cannot take an edit, null when it can (EDIT-004.2). */
export function skipReason(picture: Picture<SourceEntry>, mayWrite: (picture: Picture<SourceEntry>) => boolean): SkipReason | null {
	if (!isListingPicture(picture)) {
		return SKIP.NO_SIDECAR
	}
	return isVideoEntry(imageMember(picture)) ? SKIP.VIDEO : mayWrite(picture) ? null : SKIP.READ_ONLY
}

/** The orientation of the target with the copied turn and mirror, each as it is on the source, where it is checked. */
function pastedOrientation(target: number, { settings: { checked }, orientation }: EditClip): number {
	const [own, copied] = [turnParts(target), turnParts(orientation)]
	return orientationFrom({
		mirrored: (checked.includes(FLIP_ID) ? copied : own).mirrored,
		quarters: (checked.includes(ROTATE_ID) ? copied : own).quarters,
	})
}

/** The target's look with the copied settings; its own crop turns with the photo, `size` is the stored photo's (EDIT-006.8, .9). */
export function pastedState(target: EditState, size: Size, source: SourceFacts, clip: EditClip): EditState {
	const orientation = pastedOrientation(target.orientation, clip)
	const turned: EditSettings = { ...target.settings, crop: reorientedCrop(target.settings.crop, target.orientation, orientation) }
	return { settings: paste(turned, orientedSize(size, orientation), clip.settings, source).settings, orientation }
}

/** The edit to write for a target. */
function pastedEdit(before: EditWrite, clip: EditClip): EditWrite {
	const { settings, orientation } = pastedState({ settings: before.settings ?? NOTHING, orientation: before.orientation }, before.size, before.source, clip)
	return { ...before, settings: isNeutral(settings, before.source) ? null : settings, orientation }
}

/** How often a paste writes a picture that changes under it. */
const PASTE_WRITES = 2

/** How many sidecars a write of the picture goes to. */
function targetCount(picture: Picture<ListingEntry>): number {
	const { existing, created } = sidecarTargets(picture)
	return existing.length + created.length
}

/** Pastes onto one picture and shows it at once, on what the server holds and again on the sidecars that changed under the write; `earlier` is its failed try, whose edit before stays the one to undo to. */
async function pasteOnto(context: PasteContext, picture: Picture<ListingEntry>, clip: EditClip, earlier: TriedPaste | undefined): Promise<Pick<PasteResult, 'written' | 'failed' | 'tried'>> {
	let kept = earlier
	let traces: readonly SidecarTrace[] = []
	let fresh: FreshRead = {}
	for (let write = 1; ; write++) {
		const current = await readSaved(context, picture, fresh)
		if ('reason' in current) {
			return { written: [], failed: [current], tried: kept === undefined ? [] : [kept] }
		}
		const former = earlier === undefined ? null : formerEdit(earlier, current)
		const before = former ?? current
		const change = { picture, before, after: pastedEdit(before, clip) }
		const { failed, traces: own } = await saveEdit(context, { picture, edit: change.after }, isTurned(change), true)
		// An edit made since the failed try makes that try no part of this step.
		traces = [...(write === 1 && former !== null ? earlier?.traces ?? [] : traces), ...own]
		if (failed.length === 0) {
			return { written: [{ ...change, traces }], failed, tried: [] }
		}
		const reached = failed.length < targetCount(picture)
		if (reached) {
			fireAndLog(context.edits.reload(picture), 'read the edit after a paste that reached one sidecar')
		}
		if (kept?.reached !== true || (former === null && (reached || kept === earlier))) {
			kept = { ...change, traces, reached }
		} else if (own.length > 0) {
			kept = { ...kept, traces }
		}
		const changed = failed.filter(({ reason }) => reason === CHANGED_MEANWHILE)
		if (changed.length < failed.length || write === PASTE_WRITES) {
			return { written: [], failed, tried: [kept] }
		}
		fresh = { paths: new Set(changed.map(({ path }) => path)) }
	}
}

/** Pastes the copied settings onto the pictures in their order, one at a time; a failed one never stops the rest (EDIT-006.8, .12). */
export async function pasteEdit(pictures: readonly Picture<SourceEntry>[], clip: EditClip, { context, mayWrite, tried = [], onAnswer = () => undefined, isStopped = () => false }: PasteDeps): Promise<PasteResult> {
	let result: PasteResult = { written: [], skipped: [], failed: [], tried: [], stopped: false }
	for (const picture of pictures) {
		if (isStopped()) {
			return { ...result, stopped: true }
		}
		const reason = skipReason(picture, mayWrite)
		if (reason !== null || !isListingPicture(picture)) {
			result = { ...result, skipped: [...result.skipped, { picture, reason: reason ?? SKIP.NO_SIDECAR }] }
		} else {
			const answer = await pasteOnto(context, picture, clip, tried.find((each) => each.picture === picture))
			result = { ...result, written: [...result.written, ...answer.written], failed: [...result.failed, ...answer.failed], tried: [...result.tried, ...answer.tried] }
		}
		onAnswer(result)
	}
	return result
}
