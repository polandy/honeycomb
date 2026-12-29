// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichEntry } from '../../../src/logic/immich-asset.ts'
import type { SourceEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LoupeInfo from '../../../src/components/LoupeInfo.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { assetPicture } from '../../../src/logic/immich-asset.ts'
import { immichEntry } from '../logic/immich-fixtures.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

const mountInfo = (picture: Picture<SourceEntry>) => mount(LoupeInfo, { props: { picture, decision: UNDECIDED } })

/** The info panel's kind and rule rows, `null` for one it does not show. */
function kindAndRule(picture: Picture<SourceEntry>) {
	const wrapper = mountInfo(picture)
	const values = wrapper.findAll('dd').map((value) => value.text())
	const at = (term: string) => wrapper.findAll('dt').findIndex((found) => found.text() === term)
	return ['Kind', 'Rule'].map((term) => at(term) === -1 ? null : values[at(term)])
}

const asset = (fields: Partial<ImmichEntry>) => assetPicture(immichEntry('a1', fields), 1, 'day')

describe('LoupeInfo kind', () => {
	// spec: IMMICH-006.11
	it.each([
		['screenshot', 'screenshot-name', 'Screenshot', 'Name starts with Screenshot, Screen Shot or Bildschirmfoto'],
		['screenshot', 'png-without-camera', 'Screenshot', 'PNG without camera data'],
		['messenger', 'whatsapp-name', 'Messenger image', 'Name IMG-YYYYMMDD-WA…, no camera data'],
		['messenger', 'signal-name', 'Messenger image', 'Name signal-…, no camera data'],
		['messenger', 'facebook-name', 'Messenger image', 'Name FB_IMG_…, no camera data'],
		['messenger', 'telegram-name', 'Messenger image', 'Name photo_…@…, no camera data'],
		['messenger', 'messenger-name', 'Messenger image', 'Name received_…, no camera data'],
		['messenger', 'a-newer-rule', 'Messenger image', 'a-newer-rule'],
	] as const)('names the kind %s and what the rule %s looks at', (kind, kindRule, name, rule) => {
		expect(kindAndRule(asset({ kind, kindRule }))).toEqual([name, rule])
	})

	// spec: IMMICH-006.11
	it('shows no rule for a kind Immich tells, and neither row for a file', () => {
		expect(kindAndRule(asset({ kind: 'live', kindRule: null }))).toEqual(['Motion photo', null])
		expect(kindAndRule(asset({}))).toEqual(['Photo', null])
		expect(kindAndRule(pictureOf(listingEntry(1, '/P/IMG_1.JPG')))).toEqual([null, null])
	})
})
