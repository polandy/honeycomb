// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Fit, Size } from '../logic/loupe-zoom.ts'
import type { DisplayTurn } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { TurnOf } from '../shared/turn-context.ts'

import { reactive } from 'vue'
import { fullLongEdge, imageMember } from '../logic/image-tiers.ts'
import { fitSize, fullScale } from '../logic/loupe-zoom.ts'

/** The aspect a photo is drawn at before its size is known. */
const DEFAULT_ASPECT = 3 / 2

/** What decides how a photo fits the stage. */
interface FitSources {
	/** The size and turn of a picture's edit, null for one without an edit. */
	readonly editOf: (picture: Picture<SourceEntry>) => { readonly frame: Size | null, readonly turn: DisplayTurn | null } | null
	readonly turnOf: TurnOf
	readonly stage: () => Size
	readonly devicePixelRatio: () => number
}

/** How each picture fits the loupe's stage: by its edit, else by its loaded image, else by the listing. */
export function usePhotoFit({ editOf, turnOf, stage, devicePixelRatio }: FitSources) {
	/** Aspects learnt from loaded images, by file id; they win over the listing's size. */
	const aspects = reactive(new Map<PictureId, number>())

	/** The loaded image's aspect, which is upright, else the listing's, else the default. */
	function aspectOf(shown: SourceEntry): number {
		const listed = shown.width !== null && shown.height !== null ? shown.width / shown.height : DEFAULT_ASPECT
		return aspects.get(shown.fileId) ?? listed
	}

	return {
		/** The picture's fit, turned by the user's rotation. */
		of(picture: Picture<SourceEntry>): Fit {
			const drawn = editOf(picture)
			const frame = drawn?.frame
			const shown = imageMember(picture)
			const aspect = frame ? frame.width / frame.height : aspectOf(shown)
			const longEdge = frame ? Math.max(frame.width, frame.height) : fullLongEdge(shown)
			const fitted = fitSize((drawn?.turn ?? turnOf(picture)).swapsAxes ? 1 / aspect : aspect, stage())
			return { fitted, maxScale: fullScale(longEdge, fitted, devicePixelRatio()), stage: stage() }
		},
		/** Notes the upright aspect of a loaded image. */
		learnAspect(fileId: PictureId, aspect: number) {
			aspects.set(fileId, aspect)
		},
	}
}
