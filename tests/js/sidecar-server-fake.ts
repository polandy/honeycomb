// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { StoredDecision } from '../../src/logic/decision.ts'
import type { SavedSidecar, SidecarFailure, SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { useCull } from '../../src/cull/cull-flow.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { sidecarDecision } from '../../src/logic/xmp/decision.ts'
import { mergeDelta } from '../../src/logic/xmp/merge.ts'
import { EMPTY_PACKET } from '../../src/logic/xmp/model.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { useBundledSidecars } from '../../src/sidecars/sidecar-bundle.ts'
import { useSidecarSync } from '../../src/sidecars/sidecar-sync-run.ts'
import { ENTRIES, fakeFlags, fakeStorage, NO_SERIES, NO_TAGS, SAVED_SERIES, SET } from './app-cull.ts'
import { access } from './cull-sidecars-fake.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { CANONICAL_TIME } from './logic/xmp/xmp-builders.ts'

/** The sidecar of IMG_2, a JPEG with the file id 1. */
export const SIDECAR = { fileId: 5, path: '/Trip/B/IMG_2.JPG.xmp' }

/** What a request for the sidecar does: save and answer, save without an answer, or fail without saving. */
export type SaveMode = 'answer' | 'lose' | 'fail'

/** A server that keeps the flag rows and IMG_2's sidecar, which states `first`, across the visits of a page. */
export function sidecarServer(first: Partial<StoredDecision>, rows: readonly StoredDecision[] = []) {
	let version = 1
	let bytes = serializeXmp(mergeDelta(EMPTY_PACKET, first, false), CANONICAL_TIME)
	const etag = () => `E${version}`
	const flags = fakeFlags(rows, Object.fromEntries(rows.map(({ fileId }) => [fileId, etag()])))
	const saves: SidecarSaveItem[][] = []
	const state = { mode: 'answer' as SaveMode }
	let held: Promise<SaveMode> | null = null
	const store = (next: Uint8Array) => {
		bytes = next
		version += 1
	}

	/** Saves IMG_2's sidecar as `PUT /sidecars` does, its ETag recorded on the rows of the members named (XMP-002.21). */
	async function saveSidecars(items: readonly SidecarSaveItem[]): Promise<SidecarSaveAnswer[]> {
		saves.push([...items])
		const mode = await (held ?? state.mode)
		if (mode === 'fail') {
			return items.map(() => ({ result: 'failed' }))
		}
		const lost = mode === 'lose'
		const answers: SidecarSaveAnswer[] = []
		for (const item of items) {
			if (!('fileId' in item) || item.fileId !== SIDECAR.fileId || item.etag !== etag()) {
				answers.push({ result: 'changed' })
				continue
			}
			store(item.bytes)
			const { saved } = await flags.api.saveSidecarEtags((item.members ?? []).map((fileId) => ({ fileId, sidecarEtag: etag() })))
			answers.push({ result: 'saved', fileId: SIDECAR.fileId, etag: etag(), size: bytes.length, mtime: version, recorded: saved })
		}
		return lost ? new Promise(() => undefined) : answers
	}

	/** Opens the folder in a page of its own. */
	function visit() {
		const failures: SidecarFailure[] = []
		const scheduler = fakeScheduler()
		let savedListener = (_saved: SavedSidecar[]) => {}
		const sync = useSidecarSync({
			lookupSidecars: async (fileIds) => fileIds.map(() => ({ result: 'read', bytes, etag: etag(), size: bytes.length, mtime: version })),
			lookupXmpCache: async () => [],
			saveXmpCache: async () => undefined,
			lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' as const })),
			saveSidecars,
		}, () => CANONICAL_TIME, (failed) => failures.push(...failed), (saved) => savedListener(saved))
		const sidecars = useBundledSidecars(sync, scheduler.schedule, () => () => {})
		const cull = useCull({
			hashImage: () => new Promise(() => undefined),
			saveVisualHashes: async () => undefined,
			measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
			saveQualityValues: async () => undefined,
			wait: async () => {},
			warmPreviews: async () => undefined,
			flags: { ...flags.api },
			lookupSeries: NO_SERIES,
			saveSeries: SAVED_SERIES,
			tags: NO_TAGS,
		}, fakeStorage(), () => DEFAULT_SETTINGS, sidecars)
		savedListener = cull.sidecarsSaved
		cull.open(SET, flags.listed([...ENTRIES, listingEntry(SIDECAR.fileId, SIDECAR.path, { etag: etag(), size: bytes.length, mtime: version })]), access())
		const picture = () => cull.pictures.value.find(({ baseName }) => baseName === 'IMG_2')!
		return { cull, sidecars, readEdit: sync.readEdit, failures, picture, shown: () => cull.decisionOf(picture()) }
	}

	return {
		state,
		saves,
		flags,
		visit,
		/** Holds the next save until the test says what it does; the saves after it follow `state.mode`. */
		hold() {
			let release!: (mode: SaveMode) => void
			held = new Promise((resolve) => {
				release = resolve
			})
			return (mode: SaveMode) => {
				held = null
				release(mode)
			}
		},
		/** What the sidecar states. */
		stated: () => sidecarDecision(readXmp(bytes), false),
		/** Changes the sidecar as another program does. */
		changeElsewhere: (delta: Partial<StoredDecision>) => store(serializeXmp(mergeDelta(readXmp(bytes), delta, false), CANONICAL_TIME)),
	}
}
