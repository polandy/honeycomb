// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { albumLine, albumsFailedText } from '../../src/immich/immich-album-text.ts'
import { installMarkedCatalogue, TRANSLATED_MARK as MARK, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'

const day = (seconds: number) => `day ${seconds}`
// The stub catalogue marks a plural form, and Nextcloud's n() then translates that form once more.
const PLURAL = MARK + MARK

describe('immich-album-text', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: IMMICH-005.8
	it('says an album\'s photos, the undecided ones and its newest day', () => {
		expect(albumLine({ kind: 'counted', count: 1214, undecided: 37, newestAt: 5, complete: false, done: null, added: 0 }, day)).toBe(`${PLURAL}1,214 photos · ${PLURAL}37 undecided · day 5`)
		expect(albumLine({ kind: 'counted', count: 1, undecided: 1, newestAt: 5, complete: false, done: null, added: 0 }, day)).toBe(`${PLURAL}1 photo · ${PLURAL}1 undecided · day 5`)
	})

	// spec: IMMICH-005.11
	it('leaves the undecided count out of a complete album', () => {
		expect(albumLine({ kind: 'counted', count: 3, undecided: 0, newestAt: 5, complete: true, done: null, added: 0 }, day)).toBe(`${PLURAL}3 photos · day 5`)
	})

	// spec: IMMICH-005.10, IMMICH-005.39
	it('says Empty, Could not count, or that it counts', () => {
		expect(albumLine({ kind: 'empty' }, day)).toBe(`${MARK}Empty`)
		expect(albumLine({ kind: 'failed' }, day)).toBe(`${MARK}Could not count`)
		expect(albumLine({ kind: 'counting' }, day)).toBe(`${MARK}Counting…`)
	})

	// spec: IMMICH-005.32, IMMICH-005.38
	it('names why the albums cannot be listed, never Immich\'s text', () => {
		expect(albumsFailedText('unreachable')).toBe(`${MARK}Albums can’t be listed: ${MARK}Immich unreachable.`)
		expect(albumsFailedText('scope')).toBe(`${MARK}Albums can’t be listed: the API key lacks the album.read scope. Ask your admin to add it.`)
		expect(albumsFailedText(null)).toBe(`${MARK}Albums can’t be listed.`)
	})
})
