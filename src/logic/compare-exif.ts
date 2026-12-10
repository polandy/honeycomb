// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from './listing.ts'
import type { Picture } from './pairing.ts'
import type { Exposure } from './shake-risk.ts'

import { pictureMembers } from './pairing.ts'
import { pictureCaptureTime } from './series.ts'
import { apertureText, exposureTimeText, pictureExposure } from './shake-risk.ts'

/** The EXIF facts the two-photo compare sets side by side, each null where unknown. */
export interface ExifFacts {
	readonly captureTime: number | null
	readonly exposure: Exposure | null
	readonly camera: string | null
}

/** The rows of the EXIF table, in their order. */
/** The EXIF rows, in the order the table shows them. */
export const EXIF_ROW_IDS = ['time', 'exposure', 'aperture', 'iso', 'focal', 'camera'] as const
export type ExifRowId = typeof EXIF_ROW_IDS[number]

/** One row: the texts of A and B and whether they differ. */
export interface ExifRow {
	readonly id: ExifRowId
	readonly values: readonly [string, string]
	readonly differs: boolean
}

/** What an unknown value reads as. */
const UNKNOWN = '—'

/** A value's text, or the dash while it is unknown. */
function textOf<T>(value: T | null | undefined, format: (value: T) => string): string {
	return value === null || value === undefined ? UNKNOWN : format(value)
}

/** The texts of one fact for both photos, the time formatted by the caller's locale. */
function rowTexts(facts: ExifFacts, formatTime: (seconds: number) => string): Record<ExifRowId, string> {
	const { exposure } = facts
	return {
		time: textOf(facts.captureTime, formatTime),
		exposure: textOf(exposure?.exposureTime, exposureTimeText),
		aperture: textOf(exposure?.aperture, apertureText),
		iso: textOf(exposure?.iso, (iso) => `ISO ${iso}`),
		focal: textOf(exposure?.focalLength, (focal) => `${focal} mm`),
		camera: textOf(facts.camera, (camera) => camera),
	}
}

/** The EXIF rows of A and B, each marked where the two differ. */
export function exifRows(a: ExifFacts, b: ExifFacts, formatTime: (seconds: number) => string): ExifRow[] {
	const textsA = rowTexts(a, formatTime)
	const textsB = rowTexts(b, formatTime)
	return EXIF_ROW_IDS.map((id) => ({ id, values: [textsA[id], textsB[id]], differs: textsA[id] !== textsB[id] }))
}

/** A picture's facts, each from its RAW member where known, else its JPEG's. */
export function pictureFacts(picture: Picture<SourceEntry>): ExifFacts {
	return {
		captureTime: pictureCaptureTime(picture),
		exposure: pictureExposure(picture),
		camera: pictureMembers(picture).find((member) => member.camera !== null)?.camera ?? null,
	}
}
