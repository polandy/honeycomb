// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarWrites } from '../logic/sidecar-writes.ts'
import type { OnPageHide } from '../shared/page-hide.ts'

import { getCurrentScope, onScopeDispose, readonly, shallowRef } from 'vue'
import { pictureBundle } from '../logic/picture-bundle.ts'

/** Sidecar writes that tell whether a picture can be written without reading its sidecars first. */
type ReadAwareWrites = SidecarWrites & { readonly writesWithoutRead: (picture: Picture<ListingEntry>) => boolean }

/** The cull's sidecar writes bundled per picture: written when the user leaves the picture, after the idle time, or when the page hides if no read is needed first; `held` counts the pictures not yet written (XMP-003.25–.29, XMP-008.19, .21, ADR 0032). */
export function useBundledSidecars(sidecars: ReadAwareWrites, schedule: Schedule, onHide: OnPageHide) {
	const waiting = shallowRef<Picture<ListingEntry> | null>(null)
	const held = shallowRef(0)
	const bundle = pictureBundle<Picture<ListingEntry>>(schedule, { onWaiting: (picture) => (waiting.value = picture), onHeld: (pictures) => (held.value = pictures) })
	const stop = onHide(() => bundle.releaseIf(sidecars.writesWithoutRead))
	if (getCurrentScope() !== undefined) {
		onScopeDispose(stop)
	}

	const write: SidecarWrites['write'] = (pictures, ...rest) => bundle.add(pictures, () => sidecars.write(pictures, ...rest))
	const writeNow: SidecarWrites['write'] = (pictures, ...rest) => bundle.addNow(pictures, () => sidecars.write(pictures, ...rest))
	const writeTags: SidecarWrites['writeTags'] = (pictures, change, paths, counts) => bundle.add(pictures, () => sidecars.writeTags(pictures, change, paths, counts))
	const withholdEtags: NonNullable<SidecarWrites['withholdEtags']> = (isWithheld) => sidecars.withholdEtags?.(isWithheld)

	return { read: sidecars.read, write, writeNow, writeTags, withholdEtags, waiting, held: readonly(held), leave: bundle.leave, flush: bundle.flush }
}
