// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useCompare } from '../../../src/edit/use-compare.ts'

const scopes: ReturnType<typeof effectScope>[] = []
afterEach(() => scopes.splice(0).forEach((scope) => scope.stop()))

function compareWith(isReady = ref(true)) {
	const scope = effectScope()
	scopes.push(scope)
	const compare = scope.run(() => useCompare(() => isReady.value))!
	return { compare, scope, isReady }
}
const down = (isPrimary: boolean) => window.dispatchEvent(new PointerEvent('pointerdown', { isPrimary }))

describe('useCompare', () => {
	// spec: EDIT-004.15
	it('holds while a source is down and lets go on a lost window focus or a second finger', () => {
		const { compare } = compareWith()
		compare.hold('keyboard', true)
		down(true)
		expect(compare.isHeld.value).toBe(true)

		window.dispatchEvent(new Event('blur'))
		expect(compare.isHeld.value).toBe(false)

		compare.hold('button', true)
		down(false)
		expect(compare.isHeld.value).toBe(false)
	})

	it('holds nothing while the photo is not ready, lets go when it stops being ready, and takes a release then', async () => {
		const { compare, isReady } = compareWith()
		compare.hold('photo', true)
		isReady.value = false
		await nextTick()
		expect(compare.isHeld.value).toBe(false)

		compare.hold('keyboard', true)
		expect(compare.isHeld.value).toBe(false)
		compare.hold('keyboard', false)
		expect(compare.isHeld.value).toBe(false)
	})

	// spec: EDIT-004.16
	it('turns the split on in the middle, keeps it in its ends and starts over after off', () => {
		const { compare, isReady } = compareWith()
		expect(compare.split.value).toBeNull()
		compare.toggle()
		expect(compare.split.value).toBe(0.5)
		compare.move(1.4)
		expect(compare.split.value).toBe(1)
		compare.toggle()
		expect(compare.split.value).toBeNull()
		compare.toggle()
		expect(compare.split.value).toBe(0.5)
		isReady.value = false
		compare.toggle()
		expect(compare.split.value).toBe(0.5)
	})

	it('stops listening with its owner', () => {
		const { compare, scope } = compareWith()
		compare.hold('keyboard', true)
		scope.stop()
		window.dispatchEvent(new Event('blur'))

		expect(compare.isHeld.value).toBe(true)
	})
})
