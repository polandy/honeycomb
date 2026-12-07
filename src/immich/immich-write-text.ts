// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RatingChoice, RejectAs, SharedChoice, WriteConflict } from '../logic/immich-write-plan.ts'
import type { FailureReason, WriteTally } from '../logic/immich-write-run.ts'
import type { SendProgress } from '../logic/request-chunks.ts'

import { WRITE_BLOCK } from '../logic/immich-write-plan.ts'
import { writeBlockOf } from '../logic/immich-write-run.ts'
import { countOfText } from '../shared/feedback-text.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

const count = (value: number) => ({ count: formatNumber(value) })

/** The check's progress; `null` while the candidates load (IMMICH-004.25). */
export function checkingText(progress: SendProgress | null): string {
	if (progress === null) {
		return t('honeycomb', 'Loading your decisions…')
	}
	const { block, blocks } = writeBlockOf(progress)
	return n('honeycomb', 'Checking {count} photo with Immich · block {block} of {blocks}', 'Checking {count} photos with Immich · block {block} of {blocks}', progress.total, { ...count(progress.total), block: formatNumber(block), blocks: formatNumber(blocks) }, PLAIN_TEXT)
}

/** The write's progress (IMMICH-004.26). */
export function writingText(progress: SendProgress): string {
	const { block, blocks } = writeBlockOf(progress)
	return `${t('honeycomb', 'Writing block {block} of {blocks}', { block: formatNumber(block), blocks: formatNumber(blocks) }, undefined, PLAIN_TEXT)} · ${countOfText(progress.done, progress.total, 'photos')}`
}

/** *Written: N*, or *Written: N · Failed: M* (IMMICH-004.10). */
export function resultText({ written, failed }: WriteTally): string {
	const done = t('honeycomb', 'Written: {count}', count(written), undefined, PLAIN_TEXT)
	return failed === 0 ? done : `${done} · ${t('honeycomb', 'Failed: {count}', count(failed), undefined, PLAIN_TEXT)}`
}

/** The dialog's lead: how many photos change. */
export function changesText(assets: number): string {
	return n('honeycomb', '{count} photo changes.', '{count} photos change.', assets, count(assets), PLAIN_TEXT)
}

/** The write button, *Write N changes* (IMMICH-004.13). */
export function writeButtonText(assets: number): string {
	return n('honeycomb', 'Write {count} change', 'Write {count} changes', assets, count(assets), PLAIN_TEXT)
}

/** The footer's hint on the blocks and what is written (IMMICH-004.5). */
export function blocksHint(assets: number): string {
	const blocks = Math.max(1, Math.ceil(assets / WRITE_BLOCK))
	const written = n('honeycomb', 'Written in {count} block of up to {size} photos.', 'Written in {count} blocks of up to {size} photos.', blocks, { ...count(blocks), size: formatNumber(WRITE_BLOCK) }, PLAIN_TEXT)
	return `${written} ${t('honeycomb', 'Only Immich’s database changes; no file and no sidecar is written.')}`
}

/** The headings of the counts per kind of change (IMMICH-004.6). */
export const countHeadings = {
	rejects: (value: number) => n('honeycomb', '{count} rejected', '{count} rejected', value, count(value), PLAIN_TEXT),
	restores: (value: number) => n('honeycomb', '{count} no longer rejected', '{count} no longer rejected', value, count(value), PLAIN_TEXT),
	picks: (value: number) => n('honeycomb', '{count} picked', '{count} picked', value, count(value), PLAIN_TEXT),
	ratings: (value: number) => n('honeycomb', '{count} rating', '{count} ratings', value, count(value), PLAIN_TEXT),
	conflicts: (value: number) => n('honeycomb', '{count} to check before writing', '{count} to check before writing', value, count(value), PLAIN_TEXT),
}

/** The reject choices with their labels, the trash bin first (IMMICH-004.1, .3). */
export function rejectAsChoices(): readonly { readonly value: RejectAs, readonly label: string }[] {
	return [
		{ value: 'trash', label: t('honeycomb', 'Move to Immich trash') },
		{ value: 'archive', label: t('honeycomb', 'Archive') },
		{ value: 'rating', label: t('honeycomb', 'Rating “rejected” only') },
	]
}

/** What the chosen reject does in Immich. */
export function rejectAsText(rejectAs: RejectAs): string {
	switch (rejectAs) {
		case 'trash':
			return t('honeycomb', 'Immich moves them to its trash and empties it after 30 days. Until then you can restore them in the Immich app.')
		case 'archive':
			return t('honeycomb', 'They leave the Immich timeline and stay in the archive, with their files and albums.')
		case 'rating':
			return t('honeycomb', 'They stay in the timeline with Immich’s “rejected” rating (−1); you delete them in Immich later.')
	}
}

/** What the picks become on the connection (IMMICH-004.4). */
export function picksText(picksAsFavorites: boolean): string {
	return picksAsFavorites
		? t('honeycomb', 'They become favourites in Immich.')
		: t('honeycomb', 'Immich has no pick; on this connection picks stay in honeycomb.')
}

/** What a restored reject does in Immich. */
export function restoresText(): string {
	return t('honeycomb', 'Restored from the Immich trash or archive.')
}

/** Why the trash choice is disabled (IMMICH-004.12). */
export function lacksDeleteText(): string {
	return t('honeycomb', 'Your API key lacks asset.delete, so rejects go to the archive.')
}

/** Why the trash choice is not offered while the originals are protected (IMMICH-004.43). */
export function protectedRejectsText(): string {
	return t('honeycomb', 'Deleting is turned off by the administrator, so rejected photos stay in Immich and never go to its trash.')
}

/** What a rating does in Immich. */
export function ratingsText(): string {
	return t('honeycomb', 'Set as the Immich rating. No stars in honeycomb clears the Immich rating.')
}

/** The choices of a rating changed in Immich, honeycomb's first (IMMICH-004.7). */
export function ratingConflictChoices(): readonly { readonly value: RatingChoice, readonly label: string }[] {
	return [
		{ value: 'honeycomb', label: t('honeycomb', 'Keep honeycomb’s') },
		{ value: 'immich', label: t('honeycomb', 'Keep Immich’s') },
	]
}

/** The choices of a reject in a shared album, the trash bin first (IMMICH-004.8). */
export function sharedConflictChoices(): readonly { readonly value: SharedChoice, readonly label: string }[] {
	return [
		{ value: 'trash', label: t('honeycomb', 'Trash anyway') },
		{ value: 'archive', label: t('honeycomb', 'Archive instead') },
		{ value: 'skip', label: t('honeycomb', 'Skip') },
	]
}

/** A rating as stars, or *none*. */
function stars(rating: number | null): string {
	return rating !== null && rating > 0 ? '★'.repeat(rating) : t('honeycomb', 'none')
}

/** What a conflict says (IMMICH-004.7, .8, .9, .16). */
export function conflictText(conflict: WriteConflict): string {
	switch (conflict.kind) {
		case 'rating':
			return t('honeycomb', 'Rating changed in Immich since you decided: Immich {immich}, honeycomb {honeycomb}.', { immich: stars(conflict.immichRating), honeycomb: stars(conflict.honeycombRating) }, undefined, PLAIN_TEXT)
		case 'shared':
			return n('honeycomb', 'In the shared album “{album}”. The trash removes it there for {count} other person too.', 'In the shared album “{album}”. The trash removes it there for {count} other people too.', conflict.album.others, { album: conflict.album.name, ...count(conflict.album.others) }, PLAIN_TEXT)
		case 'trashed':
			return t('honeycomb', 'Already in the Immich trash. Counts as done; nothing is written.')
		case 'stack':
			return t('honeycomb', 'Top of a stack of {count}. Only this photo goes; Immich makes the next one the top.', count(conflict.stackSize), undefined, PLAIN_TEXT)
	}
}

/** The skipped assets, as the user chose (IMMICH-004.8). */
export function skippedText(skipped: number): string {
	return t('honeycomb', 'Skipped, as you chose: {count}', count(skipped), undefined, PLAIN_TEXT)
}

/** What a failed asset says by its reason, never Immich's text (IMMICH-004.10, .31). */
export function failedText(reason: FailureReason): string {
	const again = t('honeycomb', 'It keeps its decision in honeycomb and is offered again next time.')
	switch (reason) {
		case 'unreachable':
			return `${t('honeycomb', 'Immich did not answer.')} ${again}`
		case 'busy':
			return `${t('honeycomb', 'Immich is busy right now.')} ${again}`
		case 'key':
			return `${t('honeycomb', 'Immich refused the API key.')} ${again}`
		case 'scope':
			return `${t('honeycomb', 'Your API key lacks the scope for this change.')} ${again}`
		case 'gone':
			return t('honeycomb', 'Immich no longer holds this photo. Its decision stays in honeycomb.')
		case 'refused':
			return `${t('honeycomb', 'Immich refused this change.')} ${again}`
	}
}

/** The toast after a write that trashed assets, offering *Undo* (IMMICH-004.33). */
export function movedToTrashText(assets: number): string {
	return n('honeycomb', 'Moved {count} photo to the Immich trash', 'Moved {count} photos to the Immich trash', assets, count(assets), PLAIN_TEXT)
}

/** The toast once the undo restored assets (IMMICH-004.33). */
export function restoredText(assets: number): string {
	return n('honeycomb', 'Restored {count} photo from the Immich trash', 'Restored {count} photos from the Immich trash', assets, count(assets), PLAIN_TEXT)
}

/** The error toast for the assets the undo did not restore (IMMICH-004.33). */
export function notRestoredText(assets: number): string {
	return n('honeycomb', 'Could not restore {count} photo from the Immich trash. It stays rejected.', 'Could not restore {count} photos from the Immich trash. They stay rejected.', assets, count(assets), PLAIN_TEXT)
}

/** What the dialog says while Immich does not answer (IMMICH-004.13). */
export function downText(): string {
	return t('honeycomb', 'Immich does not answer at the moment. Your decisions stay in honeycomb; write them when Immich is back.')
}
