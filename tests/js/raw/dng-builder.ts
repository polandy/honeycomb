// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds a tiny uncompressed DNG, so the decoder's success path runs without a downloaded sample.

export const BAYER = 32803
export const LINEAR_RAW = 34892

const BYTE = 1
const ASCII = 2
const SHORT = 3
const LONG = 4
const UNIT_BYTES: Record<number, number> = { [BYTE]: 1, [ASCII]: 1, [SHORT]: 2, [LONG]: 4 }
const HEADER_BYTES = 8
const ENTRY_BYTES = 12
const INLINE_BYTES = 4

export interface DngOptions {
	readonly width: number
	readonly height: number
	readonly values: Uint16Array
	readonly photometric?: number
	readonly samplesPerPixel?: number
	/** Top, left, bottom, right of the pixels that saw light. */
	readonly activeArea: readonly [number, number, number, number]
	readonly make?: string
	/** False leaves out the DNG version, so LibRaw reads the file as the maker's own RAW. */
	readonly dngVersion?: boolean
	/** Left, top of the crop, counted from the active area. */
	readonly cropOrigin?: readonly [number, number]
	/** Width, height of the crop. */
	readonly cropSize?: readonly [number, number]
	/** The colours of the filter in DNG codes: 0 red, 1 green, 2 blue, 3 cyan, 4 magenta, 5 yellow. */
	readonly planeColors?: readonly number[]
	/** The two by two pattern, in the codes of `planeColors`. */
	readonly cfaPattern?: readonly number[]
}

/** A little-endian DNG with an RGGB pattern and four black levels, both counted from the active area. */
export function buildDng({ width, height, values, photometric = BAYER, samplesPerPixel = 1, activeArea, make = 'Honeycomb', dngVersion = true, cropOrigin, cropSize, planeColors = [0, 1, 2], cfaPattern = [0, 1, 1, 2] }: DngOptions): Uint8Array {
	const text = (value: string) => [...value, '\0'].map((char) => char.charCodeAt(0))
	const tags: (readonly [tag: number, type: number, values: readonly number[]])[] = [
		[254, LONG, [0]],
		[256, LONG, [width]],
		[257, LONG, [height]],
		[258, SHORT, Array.from({ length: samplesPerPixel }, () => 16)],
		[259, SHORT, [1]],
		[262, SHORT, [photometric]],
		[271, ASCII, text(make)],
		[272, ASCII, text('Testcam')],
		[273, LONG, [0]],
		[277, SHORT, [samplesPerPixel]],
		[278, LONG, [height]],
		[279, LONG, [values.byteLength]],
		[33421, SHORT, [2, 2]],
		[33422, BYTE, cfaPattern],
		...(dngVersion ? [[50706, BYTE, [1, 4, 0, 0]] as const] : []),
		[50710, BYTE, planeColors],
		[50713, SHORT, [2, 2]],
		[50714, SHORT, [100, 101, 102, 103]],
		[50717, SHORT, [4000]],
		...(cropOrigin ? [[50719, LONG, cropOrigin] as const] : []),
		...(cropSize ? [[50720, LONG, cropSize] as const] : []),
		[50829, LONG, activeArea],
	]
	const bytesOf = (type: number, count: number) => (UNIT_BYTES[type] ?? 0) * count
	let extra = HEADER_BYTES + 2 + tags.length * ENTRY_BYTES + INLINE_BYTES
	const pixels = extra + tags.reduce((sum, [, type, list]) => sum + (bytesOf(type, list.length) > INLINE_BYTES ? bytesOf(type, list.length) + 1 & ~1 : 0), 0)

	const file = new Uint8Array(pixels + values.byteLength)
	const view = new DataView(file.buffer)
	view.setUint32(0, 0x002A4949, true)
	view.setUint32(4, HEADER_BYTES, true)
	view.setUint16(HEADER_BYTES, tags.length, true)
	tags.forEach(([tag, type, list], index) => {
		const entry = HEADER_BYTES + 2 + index * ENTRY_BYTES
		const size = bytesOf(type, list.length)
		view.setUint16(entry, tag, true)
		view.setUint16(entry + 2, type, true)
		view.setUint32(entry + 4, list.length, true)
		let target = entry + 8
		if (size > INLINE_BYTES) {
			view.setUint32(target, extra, true)
			target = extra
			extra += size + 1 & ~1
		}
		const content = tag === 273 ? [pixels] : list
		content.forEach((value, position) => {
			const at = target + position * (size / list.length)
			if (type === LONG) {
				view.setUint32(at, value, true)
			} else if (type === SHORT) {
				view.setUint16(at, value, true)
			} else {
				view.setUint8(at, value)
			}
		})
	})
	file.set(new Uint8Array(values.buffer, values.byteOffset, values.byteLength), pixels)
	return file
}
