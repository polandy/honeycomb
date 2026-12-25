// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import ContinueCard from '../../../src/components/ContinueCard.vue'

const POSITION = { folderSet: { paths: ['/Trip'], subfolders: false }, fileId: 2, decided: 1, total: 3, updatedAt: 1 }

enableAutoUnmount(afterEach)

describe('ContinueCard', () => {
	// spec: DECISIONS-002.26
	it.each([
		['settling', '', '3 of 3 photos decided'],
		['unknown', '3 photos', undefined],
		['final', '1 of 3 photos decided', '3 of 3 photos decided'],
	] as const)('says no decided number unless the count is final: %s', (count, text, widest) => {
		const shown = mount(ContinueCard, { props: { position: { ...POSITION, count } } }).find('.continue-card__progress .decided-count')

		expect(shown.text()).toBe(text)
		expect(shown.attributes('data-widest')).toBe(widest)
		expect(shown.attributes('data-count-placeholder')).toBe(count === 'settling' ? 'true' : undefined)
	})
})
