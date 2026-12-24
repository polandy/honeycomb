// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../logic/edit/schema.ts'
import type { EditState } from '../logic/edit/session.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure, SidecarFailureReason } from '../logic/sidecar-sync.ts'
import type { EditChange } from '../logic/undo.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { EditClip } from './edit-clipboard.ts'
import type { EditContext } from './edit-context.ts'

import { paste } from '../logic/edit/clipboard.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { isVideoEntry } from '../logic/video.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'
import { logger } from '../shared/logger.ts'
import { writeEdits } from './edit-save.ts'
import { NOTHING } from './session-state.ts'
import { FLIP_ID, orientationFrom, ROTATE_ID, turnParts } from './turn-parts.ts'

/** Why a paste leaves a picture as it is. */
const SKIP = { READ_ONLY: 'readOnly', VIDEO: 'video', NO_SIDECAR: 'noSidecar' } as const
export type SkipReason = typeof SKIP[keyof typeof SKIP]

/** What a paste did, each picture in one of the lists; those after a stop in none. */
export interface PasteResult {
	readonly written: readonly EditChange[]
	readonly skipped: readonly { readonly picture: Picture<SourceEntry>, readonly reason: SkipReason }[]
	readonly failed: readonly SidecarFailure[]
	readonly stopped: boolean
}

/** What a paste works with. */
interface PasteDeps {
	readonly context: Pick<EditContext, 'read' | 'write' | 'edits'>
	readonly mayWrite: (picture: Picture<SourceEntry>) => boolean
	/** Hears of every answered picture. */
	readonly onAnswer?: (result: PasteResult) => void
	/** Asked before each picture. */
	readonly isStopped?: () => boolean
}

const FAILED: SidecarFailureReason = 'failed'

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

/** The picture's saved edit, or its failure. */
async function readBefore(context: PasteDeps['context'], picture: Picture<ListingEntry>): Promise<EditWrite | SidecarFailure> {
	const failure = (reason: SidecarFailureReason): SidecarFailure => ({ picture, path: (picture.sidecars[0] ?? imageMember(picture)).path, reason })
	try {
		const answer = await context.read(picture)
		return 'edit' in answer ? answer.edit : failure(answer.failed)
	} catch (error) {
		logger.warn('Could not read the edit to paste onto', { error })
		return failure(navigator.onLine ? FAILED : UNREACHABLE)
	}
}

/** Pastes onto one picture and shows it at once; answers what to undo, or the failures. */
async function pasteOnto(context: PasteDeps['context'], picture: Picture<ListingEntry>, clip: EditClip): Promise<EditChange | readonly SidecarFailure[]> {
	const before = await readBefore(context, picture)
	if ('reason' in before) {
		return [before]
	}
	const after = pastedEdit(before, clip)
	context.edits.put(picture, after)
	const failed = await writeEdits(context.write, [{ picture, edit: after, ...(after.orientation === before.orientation ? {} : { orientation: after.orientation }) }])
	if (failed.length > 0) {
		context.edits.takeBack(picture, after)
		return failed
	}
	context.edits.keep(picture, after)
	return { picture, before, after }
}

/** Pastes the copied settings onto the pictures in their order, one at a time; a failed one never stops the rest (EDIT-006.8, .12). */
export async function pasteEdit(pictures: readonly Picture<SourceEntry>[], clip: EditClip, { context, mayWrite, onAnswer = () => undefined, isStopped = () => false }: PasteDeps): Promise<PasteResult> {
	let result: PasteResult = { written: [], skipped: [], failed: [], stopped: false }
	for (const picture of pictures) {
		if (isStopped()) {
			return { ...result, stopped: true }
		}
		const reason = skipReason(picture, mayWrite)
		if (reason !== null || !isListingPicture(picture)) {
			result = { ...result, skipped: [...result.skipped, { picture, reason: reason ?? SKIP.NO_SIDECAR }] }
		} else {
			const answer = await pasteOnto(context, picture, clip)
			result = 'after' in answer ? { ...result, written: [...result.written, answer] } : { ...result, failed: [...result.failed, ...answer] }
		}
		onAnswer(result)
	}
	return result
}
