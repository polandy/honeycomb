// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { observeNearEnd } from '../../src/shared/observe-near.ts'

/** A stand-in IntersectionObserver that records its calls; `report` plays the browser's callback. */
function stubObserver() {
	const calls: string[] = []
	let report: (intersecting: boolean) => void = () => undefined
	let options: IntersectionObserverInit | undefined
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: (entries: { isIntersecting: boolean }[]) => void, init: IntersectionObserverInit) {
			report = (intersecting) => callback([{ isIntersecting: intersecting }])
			options = init
		}

		observe() {
			calls.push('observe')
		}

		unobserve() {
			calls.push('unobserve')
		}

		disconnect() {
			calls.push('disconnect')
		}
	})
	return { calls, report: (intersecting: boolean) => report(intersecting), options: () => options }
}

describe('observeNearEnd', () => {
	// spec: FOLDERS-007.30
	it('calls back while the target is within one screen below the root and watches it again after each call', () => {
		const stub = stubObserver()
		const root = document.createElement('div')
		const onNear = vi.fn()

		const stop = observeNearEnd(document.createElement('span'), root, onNear)
		expect(stub.options()).toEqual({ root, rootMargin: '0px 0px 100% 0px' })
		expect(stub.calls).toEqual(['observe'])

		stub.report(false)
		expect(onNear).not.toHaveBeenCalled()
		expect(stub.calls).toEqual(['observe'])

		stub.report(true)
		expect(onNear).toHaveBeenCalledOnce()
		expect(stub.calls).toEqual(['observe', 'unobserve', 'observe'])

		stop()
		expect(stub.calls.at(-1)).toBe('disconnect')
	})
})
