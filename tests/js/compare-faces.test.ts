// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ShareRect } from '../../src/logic/compare-view.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { loadFaces, useCompareFaces } from '../../src/series/compare-faces.ts'
import { listingEntry, pictureOf } from './logic/listing-entries.ts'

/** XMP bytes with one normalized face centred at (x, 0.5), 0.2 wide and high. */
function faceXmp(x: number) {
	return new TextEncoder().encode(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/" xmlns:stArea="http://ns.adobe.com/xmp/sType/Area#">
<mwg-rs:Regions rdf:parseType="Resource"><mwg-rs:RegionList><rdf:Bag><rdf:li><rdf:Description mwg-rs:Type="Face">
<mwg-rs:Area stArea:x="${x}" stArea:y="0.5" stArea:w="0.2" stArea:h="0.2" stArea:unit="normalized"/></rdf:Description></rdf:li></rdf:Bag></mwg-rs:RegionList></mwg-rs:Regions>
</rdf:Description></rdf:RDF></x:xmpmeta>`)
}

/** The face box faceXmp writes. */
const box = (x: number): ShareRect => ({ x: x - 0.1, y: 0.4, width: 0.2, height: 0.2 })

const WITH_SIDECAR = pictureOf(listingEntry(1, '/s/IMG_1.jpg'), listingEntry(2, '/s/IMG_1.xmp', { mime: 'application/octet-stream' }))
const JPEG_ONLY = pictureOf(listingEntry(3, '/s/IMG_2.jpg'))

/** Lookups that answer the sidecar and embedded XMP of the given file ids. */
function lookups(sidecars: Record<number, Uint8Array | 'notFound'>, embedded: Record<number, Uint8Array | 'none' | 'notPermitted'>) {
	return {
		sidecars: vi.fn(async (ids: readonly number[]) => ids.map((id) => {
			const bytes = sidecars[id]!
			return bytes === 'notFound' ? { result: 'notFound' as const } : { result: 'read' as const, bytes, etag: 'e', size: bytes.length, mtime: 1 }
		})),
		embedded: vi.fn(async (ids: readonly number[]) => ids.map((id) => {
			const bytes = embedded[id]!
			return typeof bytes === 'string' ? { result: bytes } : { result: 'read' as const, bytes }
		})),
	}
}

describe('loadFaces', () => {
	// spec: SERIES-010.20
	it('reads the faces of the sidecar first', async () => {
		const fake = lookups({ 2: faceXmp(0.5) }, { 1: faceXmp(0.3) })

		const loaded = await loadFaces(WITH_SIDECAR, fake)

		expect(loaded.failed).toBe(false)
		expect(loaded.faces).toHaveLength(1)
		expect(loaded.faces[0]!.x).toBeCloseTo(0.4)
		expect(fake.sidecars).toHaveBeenCalledWith([2])
		expect(fake.embedded).not.toHaveBeenCalled()
	})

	// spec: SERIES-010.20
	it('reads the JPEG embedded XMP without faces in a sidecar', async () => {
		const loaded = await loadFaces(JPEG_ONLY, lookups({}, { 3: faceXmp(0.3) }))

		expect(loaded.faces[0]!.x).toBeCloseTo(0.2)
		expect((await loadFaces(WITH_SIDECAR, lookups({ 2: 'notFound' }, { 1: faceXmp(0.3) }))).faces).toHaveLength(1)
	})

	// spec: SERIES-010.20
	it('gives none for no XMP, and none that failed for a refused read', async () => {
		await expect(loadFaces(JPEG_ONLY, lookups({}, { 3: 'none' }))).resolves.toEqual({ faces: [], failed: false })
		await expect(loadFaces(JPEG_ONLY, lookups({}, { 3: 'notPermitted' }))).resolves.toEqual({ faces: [], failed: true })
		await expect(loadFaces(pictureOf(listingEntry(4, '/s/IMG_3.cr3', { mime: 'image/x-canon-cr3' })), lookups({}, {}))).resolves.toEqual({ faces: [], failed: false })
	})
})

describe('useCompareFaces', () => {
	/** The faces of two pictures that can be changed. */
	function setUp(load: (picture: unknown) => Promise<{ faces: ShareRect[], failed: boolean }>) {
		const pictures = shallowRef([WITH_SIDECAR, JPEG_ONLY] as const)
		const scope = effectScope()
		const faces = scope.run(() => useCompareFaces(() => pictures.value, load))!
		return { pictures, faces }
	}

	// spec: SERIES-010.21
	it('jumps through the faces of A, face and eyes counted apart', async () => {
		const { faces } = setUp(async (picture) => ({ faces: picture === WITH_SIDECAR ? [box(0.7), box(0.3)] : [box(0.5)], failed: false }))
		await flushPromises()

		expect(faces.state.value).toEqual({ any: true, failed: false })
		expect(faces.jump('face')).toMatchObject({ number: 0, count: 2, boxes: [box(0.3), box(0.5)], only: null })
		expect(faces.jump('face')).toMatchObject({ number: 1, boxes: [box(0.7), box(0.7)], only: 0 })
		expect(faces.jump('eyes')).toMatchObject({ number: 0 })
	})

	// spec: SERIES-010.21
	it('has nothing to jump to without faces, and says a lookup failed', async () => {
		const { faces } = setUp(async (picture) => {
			if (picture === WITH_SIDECAR) {
				throw new Error('offline')
			}
			return { faces: [], failed: false }
		})
		await flushPromises()

		expect(faces.state.value).toEqual({ any: false, failed: true })
		expect(faces.jump('face')).toBeNull()
	})

	// spec: SERIES-010.21
	it('starts over for other photos', async () => {
		const { pictures, faces } = setUp(async () => ({ faces: [box(0.3), box(0.7)], failed: false }))
		await flushPromises()
		faces.jump('face')

		pictures.value = [JPEG_ONLY, WITH_SIDECAR]
		await nextTick()
		await flushPromises()

		expect(faces.jump('face')).toMatchObject({ number: 0 })
	})
})
