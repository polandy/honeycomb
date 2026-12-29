// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KnownBy } from './known-sidecars.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { KnownSidecar, SidecarLookupFailure } from './sidecar-sync.ts'
import type { XmpPacket } from './xmp/model.ts'

import { knownSidecar } from './known-sidecars.ts'
import { SIDECAR_EXTENSION } from './sidecars.ts'
import { readableXmp } from './xmp/parse.ts'
import { sidecarTargets } from './xmp/targets.ts'

const JPEG_MIME = 'image/jpeg'

/** What the embedded XMP endpoint answers for a JPEG other than its packet (XMP-005). */
export type EmbeddedXmpFailure = Exclude<SidecarLookupFailure, 'tooLarge'>

/** The embedded XMP endpoint's answer for one JPEG, or `unreachable` when its request failed and others did not (XMP-003.66). */
export type EmbeddedXmpAnswer =
	| { readonly result: 'read', readonly bytes: Uint8Array }
	| { readonly result: 'none' | EmbeddedXmpFailure | 'unreachable' }

/** The packet an embedded XMP adds to a picture's tags (`null` for none or a refused one), or why it was not read. */
export type EmbeddedSource = { readonly packet: XmpPacket | null } | { readonly failure: EmbeddedXmpFailure | 'unreachable' }

/** The JPEG whose embedded XMP counts for the picture's tags: while it has no sidecar of its own nor a shared one, also none honeycomb created (TAGS-002). */
export function embeddedXmpSource(picture: Picture<ListingEntry>, known: KnownBy<KnownSidecar> = new Map()): ListingEntry | null {
	const jpeg = picture.rendered
	if (jpeg?.mime !== JPEG_MIME) {
		return null
	}
	const path = replacingSidecarPath(picture)
	return path !== null && knownSidecar(picture, path, known) === undefined ? jpeg : null
}

/** The JPEG of a picture with sidecars that is newer than all of them, whose embedded XMP is compared with them: digiKam may have written into it (XMP-003.51). */
export function newerJpeg(picture: Picture<ListingEntry>): ListingEntry | null {
	const jpeg = picture.rendered
	const sidecars = sidecarTargets(picture).existing
	return jpeg?.mime === JPEG_MIME && sidecars.length > 0 && sidecars.every(({ mtime }) => jpeg.mtime > mtime) ? jpeg : null
}

/** The path of the sidecar still to create that replaces the rendered member's embedded XMP: its own or the shared one, `null` while one exists; asked only of a picture with a rendered member. */
export function replacingSidecarPath(picture: Picture<ListingEntry>): string | null {
	const ofRaw = picture.raw === null ? null : `${picture.raw.path}.${SIDECAR_EXTENSION}`
	return sidecarTargets(picture).created.find((path) => path !== ofRaw) ?? null
}

/** The path of the JPEG's own sidecar. */
export function embeddedSidecarPath(jpeg: ListingEntry): string {
	return `${jpeg.path}.${SIDECAR_EXTENSION}`
}

/** What an answer of the embedded XMP endpoint adds to a picture's tags; no answer means its request failed. */
export function embeddedSourceOf(answer: EmbeddedXmpAnswer | undefined): EmbeddedSource {
	if (answer === undefined) {
		return { failure: 'unreachable' }
	}
	if (answer.result === 'read') {
		return { packet: readableXmp(answer.bytes) }
	}
	return answer.result === 'none' ? { packet: null } : { failure: answer.result }
}
