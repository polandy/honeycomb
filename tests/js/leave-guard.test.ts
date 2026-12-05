// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { effectScope, ref } from 'vue'
import { useLeaveGuard } from '../../src/shared/leave-guard.ts'

/** Fires `beforeunload` at the target and says whether a prompt was asked for. */
function leave(target: EventTarget): boolean {
	const event = new Event('beforeunload', { cancelable: true })
	target.dispatchEvent(event)
	return event.defaultPrevented
}

describe('useLeaveGuard', () => {
	// spec: DELETE-002.34, MOVE-004.29
	it('asks before the window closes while the run is active, and not before or after it', () => {
		const target = new EventTarget()
		const active = ref(false)
		useLeaveGuard(() => active.value, target)

		expect(leave(target)).toBe(false)
		active.value = true
		expect(leave(target)).toBe(true)
		active.value = false
		expect(leave(target)).toBe(false)
	})

	// spec: DELETE-002.34
	it('asks again for a second run', () => {
		const target = new EventTarget()
		const active = ref(true)
		useLeaveGuard(() => active.value, target)
		active.value = false
		active.value = true

		expect(leave(target)).toBe(true)
	})

	// spec: XMP-008.19
	it('stops asking once its component is gone', () => {
		const target = new EventTarget()
		const scope = effectScope()
		scope.run(() => useLeaveGuard(() => true, target))
		expect(leave(target)).toBe(true)

		scope.stop()

		expect(leave(target)).toBe(false)
	})
})
