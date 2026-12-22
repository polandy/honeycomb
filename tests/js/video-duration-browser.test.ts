// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { readBrowserVideoDuration } from '../../src/shared/video-duration.ts'

describe('readBrowserVideoDuration', () => {
	// spec: GRID-001.41
	it('asks a video element of the page for the metadata of the URL', () => {
		const created: HTMLVideoElement[] = []
		const original = document.createElement.bind(document)
		document.createElement = ((tag: string) => {
			const element = original(tag)
			created.push(element as HTMLVideoElement)
			return element
		}) as typeof document.createElement
		try {
			void readBrowserVideoDuration('/clip.mp4')
		} finally {
			document.createElement = original
		}

		expect(created.map((element) => element.tagName)).toEqual(['VIDEO'])
		expect(created[0]!.preload).toBe('metadata')
		expect(created[0]!.getAttribute('src')).toBe('/clip.mp4')
	})
})
