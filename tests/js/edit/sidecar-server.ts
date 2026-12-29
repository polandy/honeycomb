// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PasteContext } from '../../../src/edit/take-back.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure, SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../../../src/logic/sidecar-sync.ts'

import { shallowRef } from 'vue'
import { reversalsOf } from '../../../src/edit/edit-context.ts'
import { usePictureEdits } from '../../../src/edit/picture-edits.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { useSidecarSync } from '../../../src/sidecars/sidecar-sync-run.ts'
import { CANONICAL_TIME, packetOf, textOf } from '../logic/xmp/xmp-builders.ts'
import { SIZE, writeOf } from './edit-fakes.ts'

/** The file id the server gives a sidecar it creates. */
export const CREATED = 900

/** A sidecar with the exposure, and whatever else another device wrote. */
export const bytesOf = (exposure: string, more: Record<string, string> = {}) => serializeXmp(packetOf({ 'crs:HasSettings': 'True', 'crs:Exposure2012': exposure, ...more }), CANONICAL_TIME)

/** A server holding sidecars by file id; a save under an outdated ETag answers `changed`. */
export function server(ids: readonly number[]) {
	let version = 0
	const held = new Map<number, { bytes: Uint8Array, etag: string }>()
	const put = (fileId: number, bytes: Uint8Array) => void held.set(fileId, { bytes, etag: `v${++version}` })
	ids.forEach((fileId) => put(fileId, bytesOf('0.00')))
	const saves: SidecarSaveItem[][] = []
	const reported: SidecarFailure[][] = []
	/** `beforeSave` runs as a save arrives, before it is judged; `duringLookup` once, after the next lookup has read and before it answers. */
	const hooks: { beforeSave?: (() => void) | undefined, duringLookup?: (() => Promise<unknown>) | undefined, unreachable?: boolean } = {}
	/** The sidecars another process is writing to. */
	const locked = new Set<number>()
	/** The sidecars it writes and then answers `failed` for, as a save that timed out. */
	const failsAfterWrite = new Set<number>()
	/** The sidecars it answers `failed` for without writing them. */
	const failsBeforeWrite = new Set<number>()
	const beforeNextSave = (run: () => void) => (hooks.beforeSave = () => {
		hooks.beforeSave = undefined
		run()
	})
	const sync = useSidecarSync({
		lookupXmpCache: async () => [],
		saveXmpCache: async () => undefined,
		lookupSidecars: async (fileIds) => {
			if (hooks.unreachable) {
				throw new Error('offline')
			}
			const answers = fileIds.map((fileId): SidecarLookupAnswer => {
				const sidecar = held.get(Number(fileId))
				if (sidecar === undefined) {
					return { result: 'notFound' }
				}
				const { bytes, etag } = sidecar
				return { result: 'read', bytes, etag, size: bytes.length, mtime: Number(etag.slice(1)) }
			})
			const during = hooks.duringLookup
			hooks.duringLookup = undefined
			await during?.()
			return answers
		},
		lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
		saveSidecars: async (items) => {
			hooks.beforeSave?.()
			saves.push([...items])
			return items.map((item): SidecarSaveAnswer => {
				const fileId = 'fileId' in item ? Number(item.fileId) : CREATED
				if (locked.has(fileId)) {
					return { result: 'locked' }
				}
				if (failsBeforeWrite.has(fileId)) {
					return { result: 'failed' }
				}
				if ('fileId' in item ? held.get(fileId)?.etag !== item.etag : held.has(fileId)) {
					return { result: 'changed', fileId }
				}
				put(fileId, item.bytes)
				if (failsAfterWrite.has(fileId)) {
					return { result: 'failed' }
				}
				return { result: 'saved', fileId, etag: `v${version}`, size: item.bytes.length, mtime: version }
			})
		},
	}, () => CANONICAL_TIME, (failed) => reported.push(failed))
	/** As another device deleting the sidecar. */
	const drop = (fileId: number) => void held.delete(fileId)
	const property = (fileId: number, name: string) => textOf(readXmp(held.get(fileId)!.bytes), name)
	/** The sidecar's text as the server holds it. */
	const text = (fileId: number) => new TextDecoder().decode(held.get(fileId)!.bytes)
	const reloaded: string[] = []
	const context: PasteContext = {
		read: async (picture, fresh) => {
			const answer = await sync.readEdit(picture, SIZE, { kind: 'rendered' }, 1, fresh)
			return 'failed' in answer ? answer : { edit: writeOf(answer.read.settings, answer.orientation), foreign: answer.read.foreign }
		},
		write: async (changes, asRead) => {
			const changeOf = (of: Picture<ListingEntry>) => changes.find(({ picture }) => picture === of)!
			return sync.writeEdit(changes.map(({ picture }) => picture), (of) => changeOf(of).edit, asRead, (of) => reversalsOf(changeOf(of)))
		},
		edits: usePictureEdits<Picture<ListingEntry>>({ read: async (picture) => {
			reloaded.push(picture.baseName)
			return null
		}, statedOf: () => null }),
		flush: async () => undefined,
		pending: shallowRef(0),
		pause: async () => undefined,
	}
	return { sync, context, put, drop, locked, failsAfterWrite, failsBeforeWrite, hooks, beforeNextSave, saves, reported, reloaded, property, text }
}
