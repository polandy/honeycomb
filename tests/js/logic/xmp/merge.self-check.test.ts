// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { XmpPacket, XmpTime } from '../../../../src/logic/xmp/model.ts'
import type * as Serialize from '../../../../src/logic/xmp/serialize.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkedSidecar, writeSidecar } from '../../../../src/logic/xmp/merge.ts'
import { XmpSelfCheckError } from '../../../../src/logic/xmp/model.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { CANONICAL_TIME, key, packetOf, seq, text, textOf } from './xmp-builders.ts'

const stub = vi.hoisted(() => ({ written: null as ((packet: XmpPacket, time: XmpTime) => Uint8Array) | null, bytes: [] as Uint8Array[] }))

vi.mock('../../../../src/logic/xmp/serialize.ts', async (actual) => {
	const real = await actual<typeof Serialize>()
	return {
		...real,
		serializeXmp: (packet: XmpPacket, time: XmpTime) => {
			const bytes = (stub.written ?? real.serializeXmp)(packet, time)
			stub.bytes.push(bytes)
			return bytes
		},
	}
})

const { serializeXmp: realSerialize } = await vi.importActual<typeof Serialize>('../../../../src/logic/xmp/serialize.ts')

/** A serializer that writes the packet with one property replaced. */
function writingWith(qualified: string, value: string) {
	return (packet: XmpPacket, time: XmpTime) => realSerialize({ ...packet, properties: new Map(packet.properties).set(key(qualified), text(value)) }, time)
}

beforeEach(() => {
	stub.written = null
	stub.bytes = []
})

describe('writeSidecar: the self-check', () => {
	// spec: XMP-001.32
	it('returns the serializer\'s bytes when they read back as merged', () => {
		const bytes = writeSidecar(null, { rating: 5 }, false, CANONICAL_TIME)

		expect(stub.bytes).toHaveLength(1)
		expect(bytes).toBe(stub.bytes[0])
		expect(textOf(readXmp(bytes), 'xmp:Rating')).toBe('5')
	})

	// spec: XMP-001.32
	it('throws XmpSelfCheckError when the bytes read back with another rating', () => {
		stub.written = writingWith('xmp:Rating', '1')

		expect(() => writeSidecar(null, { rating: 4 }, false, CANONICAL_TIME)).toThrow(new XmpSelfCheckError())
	})

	// spec: XMP-001.32
	it('throws XmpSelfCheckError when the bytes read back with other tags', () => {
		stub.written = writingWith('digiKam:TagsList', 'Elsewhere')

		expect(() => checkedSidecar(packetOf({ 'digiKam:TagsList': seq(['Anna']) }), false, CANONICAL_TIME)).toThrow(XmpSelfCheckError)
	})

	// spec: XMP-001.32
	it('throws XmpSelfCheckError when the bytes give a property a second value', () => {
		stub.written = (packet, time) => {
			const description = '<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="1"/>'
			return new TextEncoder().encode(new TextDecoder().decode(realSerialize(packet, time)).replace('</rdf:RDF>', `${description}</rdf:RDF>`))
		}

		expect(() => writeSidecar(null, { rating: 4 }, false, CANONICAL_TIME)).toThrow(XmpSelfCheckError)
	})

	// spec: XMP-001.32
	it('throws XmpSelfCheckError, not the parser\'s error, when the bytes do not parse', () => {
		stub.written = () => new TextEncoder().encode('<x:xmpmeta xmlns:x="adobe:ns:meta/">\u0001</x:xmpmeta>')

		expect(() => writeSidecar(null, { rating: 4 }, false, CANONICAL_TIME)).toThrow(XmpSelfCheckError)
	})

	// spec: XMP-001.32
	it('names neither the file nor its content in the error', () => {
		stub.written = writingWith('xmp:Rating', '1')

		expect(() => writeSidecar(null, { rating: 4 }, false, CANONICAL_TIME)).toThrow('the written sidecar does not read back as merged')
	})
})
