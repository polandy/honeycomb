// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const CENTRAL_HEADER = 0x02014b50
const ZIP64_EXTRA = 1
const LOCAL_HEADER_SIZE = 30
const CENTRAL_HEADER_SIZE = 46

/** The entries of a stored ZIP64 archive as honeycomb writes it, by name in central directory order (ADR 0093). */
export function zipEntries(zip: Buffer): Map<string, Buffer> {
	const entries = new Map<string, Buffer>()
	let at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
	while (at >= 0 && at + CENTRAL_HEADER_SIZE <= zip.length && zip.readUInt32LE(at) === CENTRAL_HEADER) {
		const nameLength = zip.readUInt16LE(at + 28)
		const extraLength = zip.readUInt16LE(at + 30)
		const commentLength = zip.readUInt16LE(at + 32)
		const name = zip.toString('utf8', at + CENTRAL_HEADER_SIZE, at + CENTRAL_HEADER_SIZE + nameLength)
		const { size, offset } = zip64Sizes(zip.subarray(at + CENTRAL_HEADER_SIZE + nameLength, at + CENTRAL_HEADER_SIZE + nameLength + extraLength))
		const start = offset + LOCAL_HEADER_SIZE + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28)
		entries.set(name, zip.subarray(start, start + size))
		at += CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength
	}
	return entries
}

function zip64Sizes(extra: Buffer): { size: number, offset: number } {
	for (let at = 0; at + 4 <= extra.length; at += 4 + extra.readUInt16LE(at + 2)) {
		if (extra.readUInt16LE(at) === ZIP64_EXTRA) {
			return { size: Number(extra.readBigUInt64LE(at + 4)), offset: Number(extra.readBigUInt64LE(at + 20)) }
		}
	}
	throw new Error('An entry without its ZIP64 sizes')
}
