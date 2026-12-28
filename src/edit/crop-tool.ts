// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { TurnDirection } from '../logic/orientation.ts'
import type { AspectId } from './crop-shape.ts'

import { computed, ref } from 'vue'
import { fit } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { FREE, keptCrop, lockedAspect, pickedCrop, swappedCrop } from './crop-shape.ts'

/** The part of the open edit the crop tools change. */
interface CroppedEdit {
	/** The crop as it is, null for none. */
	readonly crop: () => Crop | null
	/** The size of the photo as shown now, null while it loads. */
	readonly size: () => Size | null
	/** Takes a crop as part of the open gesture, else as a step. */
	readonly change: (crop: Crop | null) => void
	readonly turn: (direction: TurnDirection) => void
	readonly flip: () => void
	readonly reset: () => void
}

/** The crop tools over the open edit: the picked chip, and what each control does to the frame (EDIT-005). */
export function useCropTool(edit: CroppedEdit) {
	const picked = ref<AspectId>(FREE)
	/** The frame Straighten began with and what it made of it, so the way back gives the frame its size again. */
	let straightened: { readonly from: Crop, readonly crop: Crop | null, readonly size: Size } | null = null

	const frame = computed<Crop | null>(() => {
		const size = edit.size()
		return size === null ? null : frameOf(edit.crop(), size)
	})
	const aspect = computed(() => (frame.value === null ? null : lockedAspect(picked.value, frame.value, edit.size()!)))

	/** Changes the frame, once there is a photo. */
	function reshape(next: (frame: Crop, size: Size) => Crop) {
		const size = edit.size()
		if (size !== null && frame.value !== null) {
			edit.change(keptCrop(next(frame.value, size), size))
		}
	}

	/** Turns the photo under the upright frame, which keeps its shape and shrinks just enough. */
	function straighten(angle: number) {
		reshape((now, size) => {
			const isOwn = straightened !== null && straightened.crop === edit.crop() && straightened.size.width === size.width && straightened.size.height === size.height
			const from = isOwn ? straightened!.from : now
			const crop = fit({ ...from, angle }, size)
			straightened = { from, crop: keptCrop(crop, size), size }
			// The same object, so the next move knows its own frame again.
			return straightened.crop ?? crop
		})
	}

	return {
		/** The frame, the whole photo without a crop; null while the photo loads. */
		frame,
		/** The shape the picked chip holds the frame to, null for a free one. */
		aspect,
		/** The chip that shows as picked. */
		chip: computed<AspectId>(() => (aspect.value === null ? FREE : picked.value)),
		drag: (crop: Crop) => reshape(() => crop),
		pick: (id: AspectId) => {
			picked.value = id
			reshape((now, size) => pickedCrop(id, now, size))
		},
		swap: () => reshape(swappedCrop),
		straighten,
		turn: edit.turn,
		flip: edit.flip,
		/** Takes the crop and the angle away; the turn and the flip stay (EDIT-005.6). */
		reset: () => {
			picked.value = FREE
			edit.reset()
		},
		/** Starts over for another photo. */
		start: () => {
			picked.value = FREE
			straightened = null
		},
	}
}
