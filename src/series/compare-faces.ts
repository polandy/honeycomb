// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShareRect } from '../logic/compare-view.ts'
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { FaceJump, JumpKind } from '../logic/face-jump.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarLookupAnswer } from '../logic/sidecar-sync.ts'

import { shallowRef, watch } from 'vue'
import { faceJump } from '../logic/face-jump.ts'
import { faceRegions } from '../logic/face-regions.ts'
import { readableXmp } from '../logic/xmp/parse.ts'
import { sidecarTargets } from '../logic/xmp/targets.ts'
import { logger } from '../shared/logger.ts'

const JPEG_MIME = 'image/jpeg'

/** The read-only XMP lookups the faces come from (ADR 0096). */
export interface FaceLookups {
	sidecars(fileIds: readonly number[]): Promise<SidecarLookupAnswer[]>
	embedded(fileIds: readonly number[]): Promise<EmbeddedXmpAnswer[]>
}

/** A picture's face boxes and whether a lookup failed. */
export interface LoadedFaces {
	readonly faces: ShareRect[]
	readonly failed: boolean
}

/** Whether either photo has faces and whether a lookup failed, null while they load. */
export interface FacesState {
	readonly any: boolean
	readonly failed: boolean
}

/** The faces of the answers read, and whether one failed. */
function facesOf(answers: readonly (SidecarLookupAnswer | EmbeddedXmpAnswer)[]): LoadedFaces {
	const faces = answers.flatMap((answer) => (answer.result === 'read' ? [faceRegions(readableXmp(answer.bytes))] : []))
	return { faces: faces.find((each) => each.length > 0) ?? [], failed: answers.some(({ result }) => result !== 'read' && result !== 'none' && result !== 'notFound') }
}

/** A picture's faces from its sidecars, else from its JPEG's embedded XMP (SERIES-010.20). */
export async function loadFaces(picture: Picture<ListingEntry>, lookups: FaceLookups): Promise<LoadedFaces> {
	const sidecars = sidecarTargets(picture).existing
	const fromSidecars = sidecars.length > 0 ? facesOf(await lookups.sidecars(sidecars.map(({ fileId }) => fileId))) : { faces: [], failed: false }
	const jpeg = picture.rendered
	if (fromSidecars.faces.length > 0 || jpeg?.mime !== JPEG_MIME) {
		return fromSidecars
	}
	const fromJpeg = facesOf(await lookups.embedded([jpeg.fileId]))
	return { faces: fromJpeg.faces, failed: fromSidecars.failed || fromJpeg.failed }
}

/** The faces of the two photos, loaded once per pair, and the J and Shift J jumps through them (SERIES-010.21). */
export function useCompareFaces(pictures: () => readonly [Picture<ListingEntry>, Picture<ListingEntry>], load: (picture: Picture<ListingEntry>) => Promise<LoadedFaces>) {
	const state = shallowRef<FacesState | null>(null)
	let faces: readonly [ShareRect[], ShareRect[]] = [[], []]
	let previous: Record<JumpKind, number> = { face: -1, eyes: -1 }
	let loading = 0

	/** A picture's faces, none that failed when its lookup threw. */
	const loadOrNone = (picture: Picture<ListingEntry>) => load(picture).catch((error: unknown) => {
		logger.error('Could not read the face regions', { error })
		return { faces: [], failed: true }
	})

	watch(pictures, async (now) => {
		const mine = ++loading
		state.value = null
		previous = { face: -1, eyes: -1 }
		const [a, b] = await Promise.all([loadOrNone(now[0]), loadOrNone(now[1])])
		if (mine === loading) {
			faces = [a.faces, b.faces]
			state.value = { any: a.faces.length + b.faces.length > 0, failed: a.failed || b.failed }
		}
	}, { immediate: true })

	/** The next face or eyes jump, or null without faces. */
	function jump(kind: JumpKind): FaceJump | null {
		const next = faceJump(faces, previous[kind], kind)
		previous = { ...previous, [kind]: next?.number ?? -1 }
		return next
	}

	return { state, jump }
}
