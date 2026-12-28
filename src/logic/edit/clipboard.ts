// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { Crop, EditSettings, InputKind, SourceFacts, Values } from './schema.ts'

import { CROP_ID, GRAYSCALE_ID, settingsOf, STRAIGHTEN_ID } from './copy-selection.ts'
import { fit, fullCrop } from './geometry.ts'
import { neutral } from './schema.ts'

/** A crop frame as shares of the oriented photo. */
interface Frame {
	readonly cx: number
	readonly cy: number
	readonly w: number
	readonly h: number
}

/** What Copy settings carries. Rotate and Flip are not part of an edit, the caller carries them. */
interface Clip {
	readonly kind: InputKind
	readonly checked: readonly string[]
	/** By parameter id; null is the source's neutral, which arrives as the target's. */
	readonly values: Readonly<Record<string, number | null>>
	readonly grayscale: boolean
	readonly frame: Frame | null
	readonly angle: number
}

/** The target after a paste, and the checked settings the target's kind does not take. */
interface Pasted {
	readonly settings: EditSettings
	readonly stayed: readonly string[]
}

/** The values of one setting; all null only when all are neutral, so a white balance stays whole. */
function copied(params: readonly string[], values: Values, unedited: Values): [string, number | null][] {
	const current = params.map((id): [string, number] => [id, values[id] ?? unedited[id]!])
	const asNeutral = current.every(([id, value]) => value === unedited[id])
	return current.map(([id, value]) => [id, asNeutral ? null : value])
}

/** The checked settings of a photo; size is that of the oriented photo. */
export function copyOf(settings: EditSettings, size: Size, selection: ReadonlySet<string>, source: SourceFacts): Clip {
	const checked = settingsOf(source.kind).filter((entry) => selection.has(entry.id))
	const unedited = neutral(source).values
	const { crop } = settings
	return {
		kind: source.kind,
		checked: checked.map((entry) => entry.id),
		values: Object.fromEntries(checked.flatMap((entry) => copied(entry.params, settings.values, unedited))),
		grayscale: settings.grayscale,
		frame: crop && { cx: crop.cx / size.width, cy: crop.cy / size.height, w: crop.w / size.width, h: crop.h / size.height },
		angle: crop?.angle ?? 0,
	}
}

/** The target's crop with the checked parts of the copied one, on the photo; null when it keeps all of it. */
function pastedCrop(target: Crop | null, size: Size, clip: Clip): Crop | null {
	const takesFrame = clip.checked.includes(CROP_ID)
	const takesAngle = clip.checked.includes(STRAIGHTEN_ID)
	if (!takesFrame && !takesAngle) {
		return target
	}
	const whole = fullCrop(size)
	let frame = target ?? whole
	if (takesFrame) {
		const share = clip.frame
		frame = share === null
			? { ...whole, angle: frame.angle }
			: { cx: share.cx * size.width, cy: share.cy * size.height, w: share.w * size.width, h: share.h * size.height, angle: frame.angle }
	}
	const crop = fit(takesAngle ? { ...frame, angle: clip.angle } : frame, size)
	const keepsAll = crop.cx === 0 && crop.cy === 0 && crop.w === whole.w && crop.h === whole.h && crop.angle === 0
	return keepsAll ? null : crop
}

/** The target with the copied settings; size is that of the oriented target. */
export function paste(target: EditSettings, size: Size, clip: Clip, source: SourceFacts): Pasted {
	const taken = settingsOf(source.kind).filter((entry) => clip.checked.includes(entry.id))
	const unedited = neutral(source).values
	const values = Object.fromEntries(taken
		.flatMap((entry) => entry.params)
		.map((id) => [id, clip.values[id] ?? unedited[id]!]))
	return {
		settings: {
			values: { ...target.values, ...values },
			grayscale: taken.some((entry) => entry.id === GRAYSCALE_ID) ? clip.grayscale : target.grayscale,
			crop: pastedCrop(target.crop, size, clip),
		},
		stayed: clip.checked.filter((id) => !taken.some((entry) => entry.id === id)),
	}
}
