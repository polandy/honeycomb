// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureId } from '../logic/picture-id.ts'

import { shallowReactive } from 'vue'

/** A photo's loaded image, or its drawn edit; a new object per load, so the same element with new pixels counts as a change. */
export interface ShownImage {
	readonly element: HTMLImageElement | HTMLCanvasElement
	readonly edited: boolean
}

/** The images on the stage by photo, so one that loads late never stands for another photo. */
export function useShownImages() {
	const images = shallowReactive(new Map<PictureId, ShownImage>())
	return {
		/** The photo's image; null while it loads, or while only its other form, edited or not, is there. */
		of(id: PictureId, edited: boolean): ShownImage | null {
			const image = images.get(id)
			return image?.edited === edited ? image : null
		},
		/** Takes the image a photo now shows. */
		take: (id: PictureId, image: ShownImage) => void images.set(id, image),
		/** Forgets every photo but those on the stage. */
		keep(ids: ReadonlySet<PictureId>) {
			[...images.keys()].filter((id) => !ids.has(id)).forEach((id) => images.delete(id))
		},
	}
}
