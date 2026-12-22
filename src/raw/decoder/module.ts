// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The typed interface to the LibRaw module (scripts/libraw-wasm/README.md).
import type { LibRawModule } from './libraw.mjs'

import createLibRaw from './libraw.mjs'

/** Why a file could not be decoded. */
export type DecodeErrorCode = 'not-raw' | 'unsupported-camera' | 'damaged' | 'out-of-memory'

const DAMAGED = 'damaged'
const OUT_OF_MEMORY = 'out-of-memory'
// By the result number of raw_open, which is 0 for success.
const ERROR_CODES: readonly DecodeErrorCode[] = ['not-raw', 'unsupported-camera', DAMAGED, OUT_OF_MEMORY]

/** A file the decoder refused; the decoder takes the next file as if nothing happened. */
export class DecodeError extends Error {
	constructor(readonly code: DecodeErrorCode, options?: ErrorOptions) {
		super(code, options)
		this.name = 'DecodeError'
	}
}

/** A rectangle in sensor pixels, counted from the mosaic's first pixel. */
export interface SensorArea {
	readonly left: number
	readonly top: number
	readonly width: number
	readonly height: number
}

/** The repeating colours and black levels, row by row from the mosaic's first pixel, which fixes their phase. */
export interface SensorPattern {
	/** The side of the square: 6 for X-Trans, 2 for Bayer. */
	readonly size: number
	/** 0 red, 1 green, 2 blue, 3 the second green of a Bayer sensor. */
	readonly colors: readonly number[]
	readonly blackLevels: readonly number[]
}

/** Multipliers for red, green and blue, in the camera's own scale. */
export type Multipliers = readonly [red: number, green: number, blue: number]

/** A white balance preset of the camera, named by its EXIF LightSource code (LibRaw adds 82 for auto). */
export interface WhiteBalancePreset {
	readonly lightSource: number
	readonly multipliers: Multipliers
}

/** What the develop needs to know about the mosaic. */
export interface RawMetadata {
	readonly make: string
	readonly model: string
	/** The mosaic's own size, masked borders included. */
	readonly width: number
	readonly height: number
	/** The lit pixels from LibRaw's next whole pattern on, so a crop can start a few pixels before it. */
	readonly visible: SensorArea
	/** The part the camera keeps in its own JPEG; `visible` when the file states none inside the mosaic. */
	readonly crop: SensorArea
	readonly pattern: SensorPattern
	readonly whiteLevel: number
	readonly asShot: Multipliers
	readonly presets: readonly WhiteBalancePreset[]
	/** XYZ (D65) to camera colours, one row per camera colour. */
	readonly matrix: readonly [Multipliers, Multipliers, Multipliers]
	/** RawExposureBias in EV, null when the camera states none. */
	readonly exposureBias: number | null
	/** The dynamic range setting in percent (100, 200, 400), null when the camera states none. */
	readonly dynamicRange: number | null
}

/** A decoded file; the mosaic lives in the decoder's memory until the next `open` or `close`. */
export interface RawPicture {
	readonly metadata: RawMetadata
	readonly mosaic: Uint16Array
}

/** Decodes one file at a time. */
export interface RawDecoder {
	/** Unpacks a RAW file; rejects with a DecodeError. */
	open(file: Uint8Array): Promise<RawPicture>
	/** Frees the open picture. The memory stays reserved for the next file; ending the worker returns it. */
	close(): void
}

/** Reads the numbers in the order writeMetadata in scripts/libraw-wasm/wrapper.cpp writes them. */
class MetadataReader {
	#position: number

	constructor(private readonly heap: Float64Array, pointer: number) {
		this.#position = pointer / Float64Array.BYTES_PER_ELEMENT
	}

	next(): number {
		const value = this.heap[this.#position++]
		if (value === undefined) {
			throw new RangeError('metadata ends early')
		}
		return value
	}

	optional(): number | null {
		const value = this.next()
		return Number.isNaN(value) ? null : value
	}

	list<T>(length: number, read: () => T): T[] {
		return Array.from({ length }, read)
	}

	area(): SensorArea {
		return { left: this.next(), top: this.next(), width: this.next(), height: this.next() }
	}

	multipliers(): Multipliers {
		return [this.next(), this.next(), this.next()]
	}

	pattern(): SensorPattern {
		const size = this.next()
		const read = () => this.next()
		return { size, colors: this.list(size * size, read), blackLevels: this.list(size * size, read) }
	}

	preset(): WhiteBalancePreset {
		return { lightSource: this.next(), multipliers: this.multipliers() }
	}
}

/** The metadata of the open file; the property order is the reading order. */
function readMetadata(libraw: LibRawModule): RawMetadata {
	const reader = new MetadataReader(libraw.HEAPF64, libraw._raw_metadata())
	return {
		make: libraw.UTF8ToString(libraw._raw_make()),
		model: libraw.UTF8ToString(libraw._raw_model()),
		width: reader.next(),
		height: reader.next(),
		visible: reader.area(),
		crop: reader.area(),
		pattern: reader.pattern(),
		whiteLevel: reader.next(),
		asShot: reader.multipliers(),
		matrix: [reader.multipliers(), reader.multipliers(), reader.multipliers()],
		exposureBias: reader.optional(),
		dynamicRange: reader.optional(),
		presets: reader.list(reader.next(), () => reader.preset()),
	}
}

/** The open file's sensor values, in place. */
function readMosaic(libraw: LibRawModule, { width, height }: RawMetadata): Uint16Array {
	const start = libraw._raw_mosaic() / Uint16Array.BYTES_PER_ELEMENT
	return libraw.HEAPU16.subarray(start, start + width * height)
}

/** Unpacks the file in one instance; throws a DecodeError, or the engine's error when the module crashed. */
function decode(libraw: LibRawModule, file: Uint8Array): RawPicture {
	libraw.source = file
	try {
		const error = ERROR_CODES[libraw._raw_open(file.byteLength) - 1]
		if (error !== undefined) {
			throw new DecodeError(error)
		}
	} finally {
		// The file is the caller's; the module must not keep it alive.
		libraw.source = null
	}
	const metadata = readMetadata(libraw)
	return { metadata, mosaic: readMosaic(libraw, metadata) }
}

/** Creates a decoder from the compiled libraw.wasm; `load` is replaced only by tests. */
export function createRawDecoder(compiled: WebAssembly.Module, load: typeof createLibRaw = createLibRaw): RawDecoder {
	let instance: LibRawModule | null = null
	const start = (): Promise<LibRawModule> => load({
		instantiateWasm: (imports, done) => {
			const created = new WebAssembly.Instance(compiled, imports)
			done(created)
			return created.exports
		},
	}).catch((cause: unknown) => {
		// The module is already compiled, so only its memory can be refused.
		throw new DecodeError(OUT_OF_MEMORY, { cause })
	})
	return {
		async open(file) {
			const libraw = instance ??= await start()
			try {
				return decode(libraw, file)
			} catch (cause) {
				if (cause instanceof DecodeError) {
					throw cause
				}
				// A crash leaves the instance in an unknown state; the next file gets a new one.
				instance = null
				throw new DecodeError(DAMAGED, { cause })
			}
		},
		close() {
			instance?._raw_close()
		},
	}
}
