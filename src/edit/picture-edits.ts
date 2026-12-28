// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { shallowRef, triggerRef } from 'vue'
import { isNeutral } from '../logic/edit/schema.ts'
import { imageMember } from '../logic/image-tiers.ts'

type Known = EditWrite | null

/** A read edit with the names of the settings another program wrote beside it. */
type ReadEdit = EditWrite & { readonly foreign?: readonly string[] }

/** What the XMP cache states of a picture: the edit as text, and read; null where the listing lacks the photo's size. */
export interface StatedEdit {
	readonly text: string
	readonly edit: Known
}

/** The edits honeycomb knows per picture, for every view that shows one. */
export interface PictureEdits<P extends Picture<SourceEntry>> {
	/** The edit to show, null for none or one not known yet. */
	editOf(picture: Picture<SourceEntry>): Known
	/** Whether the picture has an edit that is not read yet. */
	isExpected(picture: Picture<SourceEntry>): boolean
	/** Whether the picture has an edit, read or not. */
	isEdited(picture: Picture<SourceEntry>): boolean
	/** The settings of another program in its sidecar, none before the first read. */
	foreignOf(picture: Picture<SourceEntry>): readonly string[]
	/** Reads the picture's edit once per listing. */
	load(picture: P): Promise<void>
	/** Reads it again, after a write that may have reached a part of the sidecars. */
	reload(picture: P): Promise<void>
	/** Shows the edit at once, before its write is answered. */
	put(picture: Picture<SourceEntry>, edit: EditWrite): void
	/** Notes the edit as the saved one. */
	keep(picture: Picture<SourceEntry>, edit: EditWrite): void
	/** Shows the saved edit again; with `put`, only while that edit still shows. */
	takeBack(picture: Picture<SourceEntry>, put?: EditWrite): void
}

/** What is known of one picture. */
interface Entry {
	/** The edit its sidecars hold; undefined before the first read. */
	saved: Known | undefined
	/** What the cache stated when `saved` was noted; another text is newer than `saved`. */
	text: string | null
	/** What the last read found of another program; a save never changes it. */
	foreign: readonly string[]
	/** An edit shown before its write is answered. */
	put: EditWrite | null
	/** The listed picture the edit was read of, and that read. */
	readOf: Picture<SourceEntry> | null
	reading: Promise<void> | null
}

/** An edit that changes the look, null for a neutral one. */
function effective(edit: Known): Known {
	return edit === null || edit.settings === null || isNeutral(edit.settings, edit.source) ? null : edit
}

/** The known edits over the cached sidecars, which `statedOf` tells of, and a read of the sidecars themselves. */
export function usePictureEdits<P extends Picture<SourceEntry>>({ read, statedOf }: { readonly read: (picture: P) => Promise<ReadEdit | null>, readonly statedOf: (picture: Picture<SourceEntry>) => StatedEdit | null }): PictureEdits<P> {
	const entries = shallowRef(new Map<PictureId, Entry>())

	/** What is known of the picture, changed in place by `change`. */
	function update(picture: Picture<SourceEntry>, change: (entry: Entry) => void) {
		const id = imageMember(picture).fileId
		const entry = entries.value.get(id) ?? { saved: undefined, text: null, foreign: [], put: null, readOf: null, reading: null }
		change(entry)
		entries.value.set(id, entry)
		triggerRef(entries)
	}

	const entryOf = (picture: Picture<SourceEntry>) => entries.value.get(imageMember(picture).fileId)
	const textOf = (picture: Picture<SourceEntry>) => statedOf(picture)?.text ?? null

	/** What was read of the sidecars or saved to them; undefined before, and once the cache states something newer. */
	function savedOf(picture: Picture<SourceEntry>): Known | undefined {
		const entry = entryOf(picture)
		return entry?.saved !== undefined && entry.text === textOf(picture) ? entry.saved : undefined
	}

	const editOf = (picture: Picture<SourceEntry>) => effective(entryOf(picture)?.put ?? savedOf(picture) ?? statedOf(picture)?.edit ?? null)

	/** Whether the cache states an edit that it cannot give and nothing else has. */
	function isExpected(picture: Picture<SourceEntry>): boolean {
		const stated = statedOf(picture)
		return stated !== null && stated.edit === null && savedOf(picture) === undefined && (entryOf(picture)?.put ?? null) === null
	}

	/** Reads the edit; an answer overtaken by a later read or a save is dropped. */
	function reload(picture: P): Promise<void> {
		const reading: Promise<void> = read(picture).then((edit) => {
			if (entryOf(picture)?.reading === reading) {
				update(picture, (entry) => {
					entry.saved = edit
					entry.foreign = edit?.foreign ?? []
					entry.text = textOf(picture)
					entry.reading = null
				})
			}
		})
		update(picture, (entry) => {
			entry.readOf = picture
			entry.reading = reading
		})
		return reading
	}

	return {
		editOf,
		isExpected,
		isEdited: (picture) => editOf(picture) !== null || isExpected(picture),
		foreignOf: (picture) => entryOf(picture)?.foreign ?? [],
		load: (picture) => {
			const entry = entryOf(picture)
			const isRead = entry?.readOf === picture && (entry.reading !== null || entry.text === textOf(picture))
			return isRead ? entry.reading ?? Promise.resolve() : reload(picture)
		},
		reload,
		put: (picture, edit) => update(picture, (entry) => {
			entry.put = edit
		}),
		keep: (picture, edit) => update(picture, (entry) => {
			entry.saved = edit
			entry.text = textOf(picture)
			entry.put = entry.put === edit ? null : entry.put
			entry.reading = null
		}),
		takeBack: (picture, put) => update(picture, (entry) => {
			entry.put = put === undefined || entry.put === put ? null : entry.put
		}),
	}
}
