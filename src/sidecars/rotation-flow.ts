// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { DisplayTurn, TurnDirection } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { XmpCacheRow } from '../logic/xmp-cache.ts'

import { computed, ref, shallowRef } from 'vue'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { displayTurn, orientationOf, rotateOrientation } from '../logic/orientation.ts'
import { pictureState } from '../logic/xmp-cache.ts'
import { logger } from '../shared/logger.ts'
import { provideTurnOf } from '../shared/turn-context.ts'

type Rows = Readonly<Ref<ReadonlyMap<number, XmpCacheRow>>>
type Write = (pictures: readonly Picture<ListingEntry>[], orientationOf: (picture: Picture<ListingEntry>) => number, asRead?: boolean) => Promise<{ written: number, failed: SidecarFailure[] }>

type Current = (picture: Picture<ListingEntry>) => Picture<ListingEntry>

const NO_TURN: DisplayTurn = { css: '', swapsAxes: false }

/** Rotating photos in quarter turns: shown at once, written as `tiff:Orientation` to the sidecars, taken back when the write fails (LOUPE-004). */
export function useRotation(rows: Rows, write: Write, current: Current) {
	/** The orientation a turn set, by the file id of the shown member, until its write is answered. */
	const turned = shallowRef<ReadonlyMap<number, number>>(new Map())
	/** The orientation last written, by file id, while a turn of the file is in flight. */
	const written = new Map<number, number>()
	const inFlight = new Map<number, number>()
	const pending = ref(0)
	const anyStated = computed(() => [...rows.value.values()].some((row) => row.orientation !== null))

	/** The orientation the picture shows: the turn just made, else its sidecars', else its file's own. */
	function orientationOfPicture(picture: Picture<SourceEntry>): number {
		const member = imageMember(picture)
		const own = turned.value.get(member.fileId)
		if (own !== undefined) {
			return own
		}
		const stated = anyStated.value && isListingPicture(picture) ? pictureState(current(picture), rows.value).orientation : null
		return stated ?? orientationOf(member.orientation)
	}

	/** The turn to show on the picture's preview, which is upright by its file's own orientation. */
	function turnOf(picture: Picture<SourceEntry>): DisplayTurn {
		if (turned.value.size === 0 && !anyStated.value) {
			return NO_TURN
		}
		return displayTurn(orientationOfPicture(picture), imageMember(picture).orientation)
	}

	/** Turns the picture a quarter to the left or right and writes it. */
	function rotate(picture: Picture<ListingEntry>, direction: TurnDirection): Promise<void> {
		return set(picture, rotateOrientation(orientationOfPicture(picture), direction))
	}

	/** Shows the picture in the orientation and writes it; it is taken back when the write fails. */
	async function set(picture: Picture<ListingEntry>, orientation: number, asRead?: boolean): Promise<void> {
		const fileId = imageMember(picture).fileId
		show(fileId, orientation)
		pending.value += 1
		inFlight.set(fileId, (inFlight.get(fileId) ?? 0) + 1)
		let kept = false
		try {
			const { written: count } = await write([picture], () => orientation, asRead)
			kept = count > 0
			if (kept) {
				written.set(fileId, orientation)
			}
		} catch (error) {
			logger.error('Could not write the orientation', { fileId, error })
		} finally {
			pending.value -= 1
			if (turned.value.get(fileId) === orientation) {
				show(fileId, kept ? undefined : written.get(fileId))
			}
			const left = (inFlight.get(fileId) ?? 1) - 1
			if (left === 0) {
				inFlight.delete(fileId)
				written.delete(fileId)
			} else {
				inFlight.set(fileId, left)
			}
		}
	}

	/** Shows or, for `undefined`, forgets the turn of the file. */
	function show(fileId: number, orientation: number | undefined) {
		const next = new Map(turned.value)
		if (orientation === undefined) {
			next.delete(fileId)
		} else {
			next.set(fileId, orientation)
		}
		turned.value = next
	}

	return { turnOf, rotate, set, pending }
}

/** The rotation of the app. */
export type Rotation = ReturnType<typeof useRotation>

/** The rotation over the sidecar sync, its turns provided to every image below. */
export function useAppRotation(sync: { readonly rows: Rows, readonly writeOrientation: Write, readonly current: Current }): Rotation {
	const rotation = useRotation(sync.rows, sync.writeOrientation, sync.current)
	provideTurnOf(rotation.turnOf)
	return rotation
}
