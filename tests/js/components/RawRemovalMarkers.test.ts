// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RawRemovalSummary from '../../../src/components/RawRemovalSummary.vue'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { mountSeriesCompare } from './mount-compare.ts'
import { DialogStub } from './stubs.ts'

const [REMOVED, KEPT] = picturesOf([
	listingEntry(1, '/Trip/IMG_1.JPG'),
	listingEntry(2, '/Trip/IMG_1.CR3'),
	listingEntry(3, '/Trip/IMG_2.JPG'),
	listingEntry(4, '/Trip/IMG_2.CR3'),
]) as Picture<ListingEntry>[]

const stateOf = (group: Element | undefined) => group!.querySelector('.file-kind-chip')!.getAttribute('data-tip')

describe('the marker bubble on the other surfaces', () => {
	// spec: GRID-001.37
	it('marks the thumbnails of the Remove RAWs summary: RAW will be removed in the first group, Keep RAW in the second', () => {
		const wrapper = mount(RawRemovalSummary, {
			props: { removal: { removed: [REMOVED!], kept: [KEPT!], rejected: 0, singles: 0 }, folderSet: { paths: ['/Trip'], subfolders: true }, busy: false },
			global: { stubs: { NcDialog: DialogStub } },
		})
		const groups = wrapper.findAll('.raw-removal__thumbs')

		expect(groups).toHaveLength(2)
		expect(stateOf(groups[0]!.element)).toBe('RAW will be removed')
		expect(stateOf(groups[1]!.element)).toBe('Keep RAW')
		expect(groups[0]!.find('.file-kind-chip').attributes('data-tip-state')).toBe('queue')
		expect(groups[1]!.find('.file-kind-chip').attributes('data-tip-state')).toBe('keep')
	})

	// spec: GRID-001.37
	it('shows the chip with its bubble in the compare caption', () => {
		const wrapper = mountSeriesCompare()
		const chip = wrapper.find('.series-compare__label .file-kind-chip')

		expect(chip.exists()).toBe(true)
		expect(chip.attributes('data-tip')).toBe('JPEG only')
		expect(chip.attributes('data-tip-state')).toBe('jpg')
	})
})
