// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RawFolder, RawPicture } from '../../../src/logic/library-raws.ts'

export const MB = 1024 * 1024

/** A pair `IMG_<raw>` with the RAW `raw`, the JPEG `raw + 1` and, when `sidecar`, the RAW's own sidecar `raw + 2`. */
export function rawPair(raw: number, overrides: Partial<RawPicture> = {}, sidecar = false): RawPicture {
	return {
		raw: { fileId: raw, name: `IMG_${raw}.CR3`, size: 20 * MB, etag: `r${raw}` },
		rendered: { fileId: raw + 1, name: `IMG_${raw}.JPG`, size: 4 * MB, etag: `j${raw}` },
		sidecars: sidecar ? [{ fileId: raw + 2, name: `IMG_${raw}.CR3.xmp`, size: 1000, etag: `x${raw}` }] : [],
		keepRaw: false,
		flag: 'picked',
		...overrides,
	}
}

/** A done folder of the RAWs listing. */
export function rawFolder(fileId: number, path: string, pictures: readonly RawPicture[], overrides: Partial<RawFolder> = {}): RawFolder {
	return { fileId, path, shared: false, writable: true, pictures, ...overrides }
}
