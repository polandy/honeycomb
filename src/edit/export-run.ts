// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ExportedFile } from '../api/index.ts'
import type { offeredSizes } from '../logic/edit/export-size.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditContext } from './edit-context.ts'
import type { SkipReason } from './paste-edit.ts'

import { storeExport } from '../api/index.ts'
import { runName } from '../logic/edit/export-many.ts'
import { withMetadata } from '../logic/edit/export-metadata.ts'
import { EXPORT_QUALITIES } from '../logic/edit/export-size.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { isListingPicture } from '../logic/listing.ts'
import { logger } from '../shared/logger.ts'
import { sizeOfPixels } from './edit-source.ts'
import { readFolderNames } from './export-folder-names.ts'
import { EditNotReadError, endsRun, manyFailureText } from './export-many-text.ts'
import { chosenSize, croppedSizes, hasLook } from './export-pixels.ts'
import { renderExport } from './export-render.ts'
import { loadExportSource } from './export-source.ts'
import { EXPORT_ENDING } from './export-text.ts'
import { skipReason } from './paste-edit.ts'
import { releaseSource } from './photo-source.ts'
import { NOTHING } from './session-state.ts'
import { readSaved } from './take-back.ts'

const NO_RAWS: ReadonlySet<string> = new Set()

/** The options all copies of a run share. */
export interface RunOptions {
	readonly folder: string
	/** A size larger than a photo exports that photo at its own. */
	readonly size: ReturnType<typeof offeredSizes>[number]['id']
	readonly quality: keyof typeof EXPORT_QUALITIES
	readonly removeLocation: boolean
}

/** What a run did, each picture in one list; `left` holds those it did not reach. */
export interface ManyResult {
	readonly written: readonly ExportedFile[]
	readonly skipped: readonly { readonly picture: Picture<SourceEntry>, readonly reason: SkipReason }[]
	/** The photos without a copy, each with the reason in the user's words. */
	readonly failed: readonly { readonly picture: Picture<ListingEntry>, readonly reason: string }[]
	readonly left: readonly Picture<ListingEntry>[]
	readonly stopped: boolean
	/** Whether a failure that every further photo would meet ended the run. */
	readonly ended: boolean
}

/** What a run needs; a test replaces the load, the render and the server. */
export interface RunDeps {
	/** Ends the run after the photo in flight. */
	readonly signal: AbortSignal
	readonly context: Pick<EditContext, 'app' | 'photos' | 'canvasLimit' | 'read' | 'write' | 'edits' | 'flush' | 'pending'>
	readonly mayWrite: (picture: Picture<SourceEntry>) => boolean
	/** What an earlier run with these options did, which this one goes on with. */
	readonly before?: Pick<ManyResult, 'written' | 'skipped'>
	/** Hears of each photo before it is loaded. */
	readonly onStart?: (picture: Picture<ListingEntry>) => void
	/** Hears of the start and of every answered photo. */
	readonly onAnswer?: (result: ManyResult) => void
	readonly loadSource?: typeof loadExportSource
	readonly render?: typeof renderExport
	readonly store?: typeof storeExport
}

/** The photos a run exports, in their order, and the pictures it leaves out: what Edit is not offered for. */
export function sortOut(pictures: readonly Picture<SourceEntry>[], mayWrite: RunDeps['mayWrite']): { readonly photos: readonly Picture<ListingEntry>[], readonly skipped: ManyResult['skipped'] } {
	const reasons = pictures.map((picture) => ({ picture, reason: skipReason(picture, mayWrite) }))
	return {
		photos: reasons.flatMap(({ picture, reason }) => (reason === null && isListingPicture(picture) ? [picture] : [])),
		skipped: reasons.flatMap(({ picture, reason }) => (reason === null ? [] : [{ picture, reason }])),
	}
}

/** Exports one photo under a name the run has not given; its pixels are freed before the upload, its bytes with the return. */
async function exportOne(picture: Picture<ListingEntry>, { folder, size: wanted, quality, removeLocation }: RunOptions, { taken, raws }: { readonly taken: Set<string>, readonly raws: ReadonlySet<string> }, { context, loadSource = loadExportSource, render = renderExport, store = storeExport }: RunDeps): Promise<ExportedFile> {
	await context.app.flushWrites()
	const edit = await readSaved(context, picture)
	if ('reason' in edit) {
		throw new EditNotReadError(edit.reason)
	}
	const name = runName(picture.baseName, hasLook(edit), taken, raws) + EXPORT_ENDING
	const settings = edit.settings ?? NOTHING
	const limit = context.canvasLimit()
	const { source, original } = await loadSource(picture, { photos: context.photos, limit })
	let bytes: Uint8Array
	try {
		const { size } = chosenSize(croppedSizes(sizeOfPixels(source.pixels), orientedSize(edit.size, edit.orientation), settings.crop, limit), wanted)
		bytes = withMetadata(await render(source, settings, size, EXPORT_QUALITIES[quality]), original, { size, removeLocation })
	} finally {
		releaseSource(source)
	}
	const file = await store({ folder, name, bytes })
	// The folder holds both where the server counted on.
	taken.add(name).add(file.name)
	return file
}

/** The names of the RAWs around the folder; none where it cannot be listed, as the server refuses their names itself. */
async function rawsIn(folder: string, { context, signal }: RunDeps): Promise<ReadonlySet<string>> {
	try {
		return (await readFolderNames(context.app, folder, signal)).raws
	} catch (error) {
		logger.warn('Could not look for RAWs around the export folder; the server refuses their names', { error })
		return NO_RAWS
	}
}

/** Exports the photos into one folder, in their order and one at a time, so never two are in memory; a failure never stops the rest unless they would all fail (EDIT-008.16). */
export async function runMany(pictures: readonly Picture<SourceEntry>[], options: RunOptions, deps: RunDeps): Promise<ManyResult> {
	const { signal, mayWrite, before = { written: [], skipped: [] }, onStart = () => undefined, onAnswer = () => undefined } = deps
	const { photos, skipped } = sortOut(pictures, mayWrite)
	const taken = new Set(before.written.map(({ name }) => name))
	let result: ManyResult = { written: before.written, skipped: [...before.skipped, ...skipped], failed: [], left: photos, stopped: false, ended: false }
	onAnswer(result)
	const names = { taken, raws: photos.length === 0 ? NO_RAWS : await rawsIn(options.folder, deps) }
	for (const [index, picture] of photos.entries()) {
		if (signal.aborted) {
			return { ...result, stopped: true }
		}
		onStart(picture)
		const left = photos.slice(index + 1)
		try {
			const file = await exportOne(picture, options, names, deps)
			result = { ...result, left, written: [...result.written, file] }
		} catch (error) {
			logger.warn('Could not export a photo of the selection', { error })
			result = { ...result, left, failed: [...result.failed, { picture, reason: manyFailureText(error) }], ended: endsRun(error) }
		}
		onAnswer(result)
		if (result.ended) {
			return result
		}
	}
	return result
}
