// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import CompareNavigator from '../../../src/components/CompareNavigator.vue'

/** The navigator of a 6000 × 4000 photo whose box measures `width` × `height`. */
function mountNavigator(width: number, height: number) {
	const wrapper = mount(CompareNavigator, {
		attachTo: document.body,
		props: { src: '/a/1024', image: { width: 6000, height: 4000 }, visible: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 } },
	})
	wrapper.element.getBoundingClientRect = () => DOMRect.fromRect({ width, height })
	return wrapper
}

const at = (clientX: number, clientY: number) => ({ pointerId: 1, clientX, clientY })

enableAutoUnmount(afterEach)

describe('CompareNavigator', () => {
	// spec: SERIES-010.3
	it('draws a 160 px copy with the visible part framed in shares of it', () => {
		const navigator = mountNavigator(160, 107)

		expect(navigator.attributes('style')).toBe('width: 160px; height: 106.666667px;')
		expect(navigator.find('.compare-two__navigator-rect').attributes('style')).toBe('left: 25%; top: 50%; width: 50%; height: 25%;')
	})

	// spec: SERIES-010.3
	it('moves by a drag in shares of the copy and stops when the pointer is up', async () => {
		const navigator = mountNavigator(160, 100)

		await navigator.trigger('pointermove', at(0, 0))
		await navigator.trigger('pointerdown', at(10, 10))
		await navigator.trigger('pointermove', at(26, 20))
		await navigator.trigger('pointermove', at(42, 20))
		await navigator.trigger('pointerup', at(42, 20))
		await navigator.trigger('pointermove', at(80, 80))

		expect(navigator.emitted('move')).toEqual([[0.1, 0.1], [0.1, 0]])
	})

	// spec: SERIES-010.3
	it('ignores a drag over a box not laid out yet', async () => {
		const navigator = mountNavigator(0, 0)

		await navigator.trigger('pointerdown', at(10, 10))
		await navigator.trigger('pointermove', at(26, 20))
		await navigator.trigger('pointercancel', at(26, 20))

		expect(navigator.emitted('move')).toBeUndefined()
	})
})
