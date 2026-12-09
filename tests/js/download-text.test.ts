// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { downloadFailedText, downloadStartedText, nothingReadableText, preparingDownloadText } from '../../src/download/download-text.ts'

describe('download texts', () => {
	// spec: DOWNLOAD-001.15
	it('says what started, with the files left out only when there are some', () => {
		expect(downloadStartedText({ pictures: 12, files: 20, skipped: 0, bytes: 240 * 1024 * 1024 })).toBe('Downloading 12 photos · 240 MB')
		expect(downloadStartedText({ pictures: 12, files: 20, skipped: 2, bytes: 240 * 1024 * 1024 })).toBe('Downloading 12 photos · 240 MB · 2 files left out: not readable')
		expect(downloadStartedText({ pictures: 1, files: 1, skipped: 1, bytes: 0 })).toBe('Downloading 1 photo · 0 kB · 1 file left out: not readable')
		expect(downloadStartedText({ pictures: 1200, files: 2400, skipped: 0, bytes: 1024 })).toBe('Downloading 1,200 photos · 1 kB')
	})

	// spec: DOWNLOAD-001.15
	it('names the busy trigger, nothing readable and a failed check', () => {
		expect(preparingDownloadText()).toBe('Preparing the download…')
		expect(nothingReadableText()).toBe('None of these photos can be read. Nothing was downloaded.')
		expect(downloadFailedText()).toBe('Could not start the download. Nothing was downloaded. Try again.')
	})
})
