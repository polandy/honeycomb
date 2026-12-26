// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Picture } from '../../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../../../src/logic/pairing.ts'
import { sidecarTargets } from '../../../../src/logic/xmp/targets.ts'

interface Entry {
	readonly path: string
}

/** The pair `IMG_0001.NEF` + `IMG_0001.JPG` in `photos` with the given sidecars. */
function pair(...sidecars: readonly string[]): Picture<Entry> {
	return {
		raw: { path: 'photos/IMG_0001.NEF' },
		rendered: { path: 'photos/IMG_0001.JPG' },
		folder: 'photos',
		baseName: 'IMG_0001',
		sidecars: sidecars.map((name) => ({ path: `photos/${name}` })),
		ambiguous: false,
	}
}

/** The targets as paths. */
function targets(picture: Picture<Entry>) {
	const { existing, created } = sidecarTargets(picture)
	return { existing: existing.map((entry) => entry.path), created }
}

describe('sidecarTargets', () => {
	// spec: XMP-003.52
	it('creates one shared sidecar named after the base name where the folder shares its sidecars', () => {
		expect(targets({ ...pair(), sharedSidecars: true }).created).toEqual(['photos/IMG_0001.xmp'])
		expect(targets({ ...pair('IMG_0001.xmp'), sharedSidecars: true })).toEqual({ existing: ['photos/IMG_0001.xmp'], created: [] })
		expect(targets({ ...pair(), sharedSidecars: false }).created).toEqual(['photos/IMG_0001.NEF.xmp', 'photos/IMG_0001.JPG.xmp'])
	})

	// spec: XMP-001.20
	it.each([
		['the RAW member\'s sidecar only', pair('IMG_0001.NEF.xmp'), ['photos/IMG_0001.NEF.xmp'], ['photos/IMG_0001.JPG.xmp']],
		['the shared sidecar only', pair('IMG_0001.xmp'), ['photos/IMG_0001.xmp'], []],
		['a darktable duplicate besides', pair('IMG_0001.NEF.xmp', 'IMG_0001_01.NEF.xmp'), ['photos/IMG_0001.NEF.xmp'], ['photos/IMG_0001.JPG.xmp']],
		['a darktable duplicate only', pair('IMG_0001_01.NEF.XMP'), [], ['photos/IMG_0001.NEF.xmp', 'photos/IMG_0001.JPG.xmp']],
		['both members\' sidecars in another case', pair('img_0001.nef.XMP', 'IMG_0001.JPG.xmp'), ['photos/img_0001.nef.XMP', 'photos/IMG_0001.JPG.xmp'], []],
	])('writes a pair with %s', (_, picture, existing, created) => {
		expect(targets(picture)).toEqual({ existing, created })
	})

	// spec: XMP-001.20
	it('creates the sidecar of a single without one', () => {
		const single: Picture<Entry> = { raw: null, rendered: { path: 'IMG_0002.JPG' }, folder: '', baseName: 'IMG_0002', sidecars: [], ambiguous: false }
		expect(targets(single)).toEqual({ existing: [], created: ['IMG_0002.JPG.xmp'] })
	})
})

describe('sidecarTargets of an ambiguous single', () => {
	// spec: XMP-003.52
	it('creates `<member file>.xmp` for each, in a folder whose sidecars are shared', () => {
		const paths = ['/Trip/IMG_1.NEF', '/Trip/IMG_1.xmp', '/Trip/A.NEF', '/Trip/A.JPG', '/Trip/A.jpg']

		const pictures = pairPictures(paths.map((path) => ({ path })), DEFAULT_PAIRING_SETTINGS)
		const created = pictures.filter((picture) => picture.ambiguous).flatMap((picture) => sidecarTargets(picture).created)

		expect(created.toSorted()).toEqual(['/Trip/A.JPG.xmp', '/Trip/A.NEF.xmp', '/Trip/A.jpg.xmp'])
	})
})

describe('sidecarTargets of a video', () => {
	// spec: XMP-001.38
	it('creates `<file name>.xmp` for a video, even in a folder whose photos share base-named sidecars', () => {
		const photo = { path: '/Trip/IMG_1.JPG' }
		const shared = { path: '/Trip/IMG_1.xmp' }
		const clip = { path: '/Trip/clip.mp4' }

		const pictures = pairPictures([photo, shared, clip], DEFAULT_PAIRING_SETTINGS)
		const video = pictures.find((picture) => picture.baseName === 'clip')!

		expect(video.sharedSidecars).toBeUndefined()
		expect(sidecarTargets(video).created).toEqual(['/Trip/clip.mp4.xmp'])
	})

	// spec: XMP-001.38
	it('finds an existing `clip.mp4.xmp` as the video\'s own sidecar and creates none', () => {
		const clip = { path: '/Trip/clip.mp4' }
		const sidecar = { path: '/Trip/clip.mp4.xmp' }

		const [video] = pairPictures([clip, sidecar], DEFAULT_PAIRING_SETTINGS)

		expect(targets(video!)).toEqual({ existing: ['/Trip/clip.mp4.xmp'], created: [] })
	})
})
