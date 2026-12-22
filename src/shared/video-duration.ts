// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const VIDEO_TAG = 'video'
const PRELOAD_METADATA = 'metadata'
const METADATA_EVENT = 'loadedmetadata'
const ERROR_EVENT = 'error'

/** The part of a `<video>` element the duration read needs, so a test can stand in for it. */
export interface MetadataVideo {
	preload: string
	src: string
	readonly duration: number
	addEventListener: (type: typeof METADATA_EVENT | typeof ERROR_EVENT, listener: () => void, options: { once: boolean }) => void
}

/** Reads a video's duration in seconds from its metadata alone; null when the browser cannot read it (ADR 0125). */
export function readVideoDuration(url: string, create: () => MetadataVideo): Promise<number | null> {
	return new Promise((resolve) => {
		const video = create()
		const finish = (duration: number | null): void => {
			video.src = ''
			resolve(duration)
		}
		video.preload = PRELOAD_METADATA
		video.addEventListener(METADATA_EVENT, () => finish(Number.isFinite(video.duration) ? video.duration : null), { once: true })
		video.addEventListener(ERROR_EVENT, () => finish(null), { once: true })
		video.src = url
	})
}

/** Reads the duration of the video at `url` with a `<video>` element of the page. */
export function readBrowserVideoDuration(url: string): Promise<number | null> {
	return readVideoDuration(url, () => document.createElement(VIDEO_TAG))
}
