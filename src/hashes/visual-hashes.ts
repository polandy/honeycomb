// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { HashState } from '../logic/hash-progress.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { StoredVisualHash } from '../logic/visual-hash.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { computed, shallowRef, triggerRef } from 'vue'
import { hashProgress } from '../logic/hash-progress.ts'
import { hashConcurrency } from '../logic/hash-workers.ts'
import { imageMember, smallSource } from '../logic/image-tiers.ts'
import { hashablePictures } from '../logic/series.ts'
import { VISUAL_HASH_METHOD } from '../logic/visual-hash.ts'
import { useBackgroundValues, versionKey } from '../shared/background-values.ts'
import { removeStored } from '../shared/browser-storage.ts'

/** The browser storage key under which earlier versions kept the visual hashes (ADR 0021); removed when a cull opens. */
export const VISUAL_HASHES_KEY = 'honeycomb.visualHashes'

/** The listed hash of a member when it was taken by the current method, else null (SERIES-003.30). */
export function currentHash(member: ListingEntry): string | null {
	return member.visualHash?.method === VISUAL_HASH_METHOD ? member.visualHash.hash : null
}

/** Computes the visual hash of a member's image. */
export type HashImage = (member: ListingEntry) => Promise<string>

/** Stores computed visual hashes on the server. */
export type SaveVisualHashes = (hashes: readonly StoredVisualHash[]) => Promise<unknown>

/** What the cull's visual hashes need: the hasher, the save and a wait of seconds for a limited save (ADR 0026). */
export interface VisualHashApi {
	readonly hashImage: HashImage
	readonly saveVisualHashes: SaveVisualHashes
	readonly wait: (seconds: number) => Promise<void>
	/** Whether the cull hashes nothing for now, while a Similarity run hashes (SERIES-003.33). */
	readonly paused?: () => boolean
}

/** A hasher that hands the small grid preview's URL, already in the browser's cache, to the hash workers (SERIES-003.26). */
export function hashInWorkers(workers: { readonly hash: (url: string) => Promise<string> }, urlFor: ImageUrlFor) {
	return (member: Pick<ListingEntry, 'fileId' | 'mtime'>) => workers.hash(smallSource(member, urlFor))
}

/** How many new hashes count for the series in one step (SERIES-003.32). */
const PUBLISH_EVERY = 200

/** The visual hashes of the shown pictures, missing ones computed in tile order, `concurrency` at once, and saved; a failed version not again (SERIES-001.17, SERIES-003.12, .32). */
export function useVisualHashes(api: VisualHashApi, storage: BrowserStorage, pictures: () => readonly Picture<ListingEntry>[], concurrency = hashConcurrency(navigator.hardwareConcurrency)) {
	removeStored(storage, VISUAL_HASHES_KEY)
	const published = shallowRef(new Map<string, string>())
	const fresh: [key: string, hash: string][] = []
	const hashable = computed(() => hashablePictures(pictures()).map(imageMember))
	const hashableKeys = computed(() => new Set(hashable.value.map(versionKey)))
	let held = false
	const hashes = useBackgroundValues<string, StoredVisualHash>({
		compute: api.hashImage,
		save: api.saveVisualHashes,
		wait: api.wait,
		row: (member, hash) => ({ fileId: member.fileId, etag: member.etag, method: VISUAL_HASH_METHOD, hash }),
		listed: (member) => currentHash(member) !== null,
		failures: { compute: 'Could not hash the preview', save: 'Could not save the visual hashes' },
		computed: (key, hash) => {
			fresh.push([key, hash])
			if (!held && fresh.length >= PUBLISH_EVERY) {
				publish()
			}
		},
		settled: () => {
			if (!held) {
				publish()
			}
		},
		concurrency,
	}, () => hashable.value, () => !(api.paused?.() ?? false))

	/** Makes the hashes computed since the last step count for the series, in one step (SERIES-003.32). */
	function publish() {
		if (fresh.length === 0) {
			return
		}
		for (const [key, hash] of fresh.splice(0)) {
			published.value.set(key, hash)
		}
		triggerRef(published)
	}

	/** The hash state of a member, or null when it is not hashable (SERIES-003.16). */
	function stateOf(member: ListingEntry): HashState | null {
		if (!hashableKeys.value.has(versionKey(member))) {
			return null
		}
		const state = hashes.stateOf(member)
		return state === 'done' ? 'hashed' : state
	}

	return {
		/** The hash state of the picture's shown member, or null when it is not hashable. */
		stateOf: (picture: Picture<ListingEntry>) => stateOf(imageMember(picture)),
		/** How far the hashes of the hashable pictures are (SERIES-003.18–.20). */
		progress: computed(() => hashProgress(hashable.value.map((member) => stateOf(member)!), hashes.saveFailed.value)),
		/** Whether a hashable picture still waits for its hash. */
		pending: computed(() => hashable.value.some((member) => stateOf(member) === 'pending')),
		/** The visual hash of the picture's shown member, or null while it has none. */
		hashOf(picture: Picture<ListingEntry>) {
			const member = imageMember(picture)
			return currentHash(member) ?? published.value.get(versionKey(member)) ?? null
		},
		/** Holds new hashes back from the series, as while the series compare is open, and shows them on release. */
		hold(hold: boolean) {
			held = hold
			if (!hold) {
				publish()
			}
		},
	}
}
