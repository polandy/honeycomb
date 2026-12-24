// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { PictureId } from '../picture-id.ts'
import type { Crop, EditSettings, SourceFacts } from './schema.ts'

import { frameOf } from './reference.ts'
import { isNeutral, neutralValue, paramsOf } from './schema.ts'

/** The pixels a thumbnail is drawn from: the rendered file, a RAW's proxy, or the rendered file in place of a missing proxy (EDIT-012). */
export type SourcePart = 'rendered' | 'proxy' | 'approximate'

/** What a thumbnail depends on, and nothing else (EDIT-007.8). */
interface ThumbFacts {
	readonly fileId: PictureId
	/** The version of the photo's file. */
	readonly etag: string
	readonly edit: { readonly settings: EditSettings | null, readonly source: SourceFacts } | null
	/** The EXIF orientation the photo is shown in. */
	readonly orientation: number
	readonly tier: number
	readonly pipelineVersion: number
	readonly sourcePart: SourcePart
}

/** How much a source may be enlarged before the next larger tier is taken. */
const UNSEEN_ENLARGEMENT = 1.25

const shortSide = ({ width, height }: Size) => Math.min(width, height)

/** The settings that differ from neutral, always in the same order; null for an edit that changes nothing. */
function digestOf(edit: ThumbFacts['edit']): readonly unknown[] | null {
	if (edit === null || edit.settings === null || isNeutral(edit.settings, edit.source)) {
		return null
	}
	const { source, settings: { values, grayscale, crop } } = edit
	const moved = paramsOf(source.kind).flatMap((spec) => {
		const value = values[spec.id] ?? neutralValue(spec, source)
		return value === neutralValue(spec, source) ? [] : [[spec.id, value]]
	})
	return [moved, grayscale, crop === null ? null : [crop.cx, crop.cy, crop.w, crop.h, crop.angle]]
}

/** The key a thumbnail is kept under; a neutral edit gives the one of an unedited photo. */
export function thumbKey({ fileId, etag, edit, orientation, tier, pipelineVersion, sourcePart }: ThumbFacts): string {
	return JSON.stringify([fileId, etag, digestOf(edit), orientation, tier, pipelineVersion, sourcePart])
}

/** The tier to draw a cropped photo of `size` from where a whole one takes `wanted`: a larger one once the short side of the kept part would be enlarged visibly (EDIT-007.12). */
export function sourceTier<Tier extends number>(size: Size, crop: Crop | null, wanted: Tier, tiers: readonly Tier[]): Tier {
	const { w, h } = frameOf(crop, size)
	const needed = wanted * shortSide(size) / Math.min(w, h)
	return tiers.find((tier) => tier >= wanted && tier * UNSEEN_ENLARGEMENT >= needed) ?? tiers.at(-1)!
}

/** The size to keep a thumbnail in: its short side as long as a whole photo's of `size` at the `wanted` tier, never enlarged. */
export function thumbSize(kept: Size, size: Size, wanted: number): Size {
	const side = wanted * shortSide(size) / Math.max(size.width, size.height)
	const scale = Math.min(1, side / shortSide(kept))
	return { width: Math.max(1, Math.round(kept.width * scale)), height: Math.max(1, Math.round(kept.height * scale)) }
}
