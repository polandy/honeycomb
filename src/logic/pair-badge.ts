// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PairingEntry, Picture } from './pairing.ts'
import type { PairingKind } from './picture-filter.ts'

import { parseFileName } from './file-name.ts'
import { VIDEO_EXTENSIONS } from './pairing.ts'
import { pairingKind } from './picture-filter.ts'

/** Extensions the chip's words shorten to the name photographers know. */
const SHORT_EXTENSIONS = new Map([['jpeg', 'jpg']])

/** Rendered extensions the chip shows as HEIC; every other rendered file shows as JPG. */
const HEIC_EXTENSIONS = new Set(['heic', 'heif', 'hif'])

/** One slot of the file kind chip: its text and whether that member is there. */
export interface KindSlot {
	readonly text: string
	readonly present: boolean
}

/** Which members a picture has, as the file kind chip shows it (GRID-001.4). */
export interface FileKind {
	readonly kind: PairingKind
	readonly raw: KindSlot
	readonly rendered: KindSlot
	/** Whether the RAW slot shows Keep RAW; only a present RAW can. */
	readonly keepRaw: boolean
	/** The real extensions: both of a pair, rendered first, else the single's. */
	readonly extensions: string
}

/** The chip's text of a rendered member that is neither HEIC nor a video. */
const JPEG_TEXT = 'JPG'

/** The chip's text of a rendered member: HEIC, a video's own extension, else JPG (ADR 0125). */
function renderedChipText(extension: string): string {
	if (HEIC_EXTENSIONS.has(extension)) {
		return 'HEIC'
	}
	return VIDEO_EXTENSIONS.includes(extension) ? extension.toUpperCase() : JPEG_TEXT
}

/** The file kind of a picture; `keepRaw` is its decision's Keep RAW. */
export function fileKind(picture: Picture<PairingEntry>, keepRaw: boolean): FileKind {
	const { raw, rendered } = picture
	const renderedText = rendered === null ? JPEG_TEXT : renderedChipText(parseFileName(rendered.path).extension)
	const extensions = [rendered, raw].filter((member) => member !== null).map(badgeExtension).join('+')
	return {
		kind: pairingKind(picture),
		raw: { text: 'RAW', present: raw !== null },
		rendered: { text: renderedText, present: rendered !== null },
		keepRaw: keepRaw && raw !== null,
		extensions,
	}
}

/** Whether any picture has a RAW, so a rendered-only badge tells it apart (GRID-001.28). */
export function hasRaw(pictures: readonly Picture<PairingEntry>[]): boolean {
	return pictures.some((picture) => picture.raw !== null)
}

/** The member's extension as the badge shows it. */
export function badgeExtension(member: PairingEntry): string {
	const { extension } = parseFileName(member.path)
	return (SHORT_EXTENSIONS.get(extension) ?? extension).toUpperCase()
}
