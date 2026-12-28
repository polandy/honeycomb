// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 3600

/** Whether the entry is a video, by the mime type Nextcloud gave it (ADR 0125). */
export function isVideoEntry(entry: { readonly mime: string }): boolean {
	return entry.mime.startsWith('video/')
}

/** A duration as `0:07` or, from an hour, `1:02:03`; null for a length that is no finite positive number. */
export function formatDuration(seconds: number): string | null {
	if (!Number.isFinite(seconds) || seconds <= 0) {
		return null
	}
	const whole = Math.round(seconds)
	const hours = Math.floor(whole / SECONDS_PER_HOUR)
	const minutes = Math.floor((whole % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)
	const rest = String(whole % SECONDS_PER_MINUTE).padStart(2, '0')
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** The WebDAV path of a file below the user's files: each segment encoded, the leading `/` kept. */
export function davFilePath(path: string): string {
	return path.split('/').map(encodeURIComponent).join('/')
}
