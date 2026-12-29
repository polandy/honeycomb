// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Attention } from '../../../src/logic/end-summary.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeEndCard from '../../../src/components/LoupeEndCard.vue'
import { nameOf } from './accessible-name.ts'

enableAutoUnmount(afterEach)

const FACTS = { raw: { stay: 0, total: 0 }, bytes: { now: 0, after: 0 }, deleting: null, kinds: { pairs: 0, rawOnly: 0, renderedOnly: 5 }, taken: null }

/** The end card with the attention points and the retry. */
function mountCard(attention: Attention[], retry: (() => void) | null) {
	const end = { folder: 'Alps', path: '/Photos/Alps', previous: null, next: null, decided: 5, total: 5, summary: { facts: FACTS, attention, retry } }
	return mount(LoupeEndCard, { props: { end, count: 5 }, attachTo: document.body })
}

const tryAgain = (wrapper: ReturnType<typeof mountCard>) => wrapper.findAll('button').find((each) => nameOf(each.element) === 'Try again')

describe('LoupeEndCard: Try again', () => {
	// spec: BROWSE-003.32
	it('retries beside Last change not saved and keeps the focus on the card', async () => {
		const retry = vi.fn()
		const wrapper = mountCard([{ kind: 'notSaved' }], retry)
		const button = tryAgain(wrapper)!
		;(button.element as HTMLElement).focus()

		await button.trigger('click')

		expect(retry).toHaveBeenCalledOnce()
		expect(document.activeElement).toBe(wrapper.find('.loupe-end-card').element)
	})

	it.each<[string, Attention[], (() => void) | null]>([
		['nothing can be saved again', [{ kind: 'notSaved' }], null],
		['saves are still open', [{ kind: 'saving', count: 1 }], () => undefined],
		['all is saved', [], () => undefined],
	])('offers no Try again while %s', (_, attention, retry) => {
		expect(tryAgain(mountCard(attention, retry))).toBeUndefined()
	})
})
