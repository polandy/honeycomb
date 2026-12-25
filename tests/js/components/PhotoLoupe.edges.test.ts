// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DecisionIntent } from '../../../src/logic/decision-change.ts'
import type { Settings } from '../../../src/logic/settings.ts'

import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VIEW_PRESETS } from '../../../src/logic/browse-preset.ts'
import { DEFAULT_SETTINGS } from '../../../src/logic/settings.ts'
import { mountLoupe } from './mount-loupe.ts'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

const LANDSCAPE_TOUCH = '(orientation: landscape) and (pointer: coarse)'

/** A media query list the test can turn, as the device turns. */
class TurnableList {
	listeners = new Set<() => void>()
	constructor(public matches: boolean) {}
	addEventListener(_type: string, listener: () => void) {
		this.listeners.add(listener)
	}

	removeEventListener(_type: string, listener: () => void) {
		this.listeners.delete(listener)
	}

	turn(matches: boolean) {
		this.matches = matches
		this.listeners.forEach((listener) => listener())
	}
}

/** The Cull loupe at `index` on a device in landscape on touch, or in portrait; `turn` turns it. */
async function mountEdges(landscape = true, settings: Partial<Settings> = {}, props: Record<string, unknown> = {}) {
	const touch = new TurnableList(landscape)
	const other = new TurnableList(false)
	vi.stubGlobal('matchMedia', (query: string) => (query === LANDSCAPE_TOUCH ? touch : other))
	const decided: DecisionIntent[] = []
	const mounted = await mountLoupe(4, {}, false, {
		settings: { ...DEFAULT_SETTINGS, ...settings },
		preset: VIEW_PRESETS.cull,
		undoable: true,
		status: null,
		onDecide: (intent: DecisionIntent) => decided.push(intent),
		...props,
	})
	const painted = mounted.wrapper.findAll('.loupe-stage__image').find((image) => image.attributes('alt') !== '')
	await painted!.trigger('load')
	return { ...mounted, decided, turn: async (matches: boolean) => {
		touch.turn(matches)
		await mounted.wrapper.vm.$nextTick()
	} }
}

type Wrapper = Awaited<ReturnType<typeof mountEdges>>['wrapper']
const labels = (wrapper: Wrapper, side: string) => wrapper.findAll(`.loupe-edges__stack[data-side="${side}"] button`).map((each) => each.attributes('aria-label'))
const edgeButton = (wrapper: Wrapper, label: string) => wrapper.find(`.loupe-edges button[aria-label="${label}"]`)

describe('PhotoLoupe: the controls at the edges', () => {
	// spec: LOUPE-002.22
	it('shows Reject above Next at the right edge and Pick above Undo at the left, and no bar', async () => {
		const { wrapper } = await mountEdges()
		expect(labels(wrapper, 'right')).toEqual(['Reject', 'Next'])
		expect(labels(wrapper, 'left')).toEqual(['Pick', 'Undo'])
		expect(wrapper.find('.loupe-bar').exists()).toBe(false)
		expect(wrapper.find('.action-bar__row button.pick-toggle').exists()).toBe(false)
		expect(wrapper.find('.loupe-status-line').exists()).toBe(true)
	})

	// spec: LOUPE-002.22
	it('keeps the bar in portrait', async () => {
		const { wrapper } = await mountEdges(false)
		expect(wrapper.find('.loupe-bar').exists()).toBe(true)
		expect(wrapper.find('.loupe-edges').exists()).toBe(false)
	})

	// spec: LOUPE-002.22
	it('rejects, picks, goes on and undoes from the edges', async () => {
		const { wrapper, decided } = await mountEdges(true, { autoAdvance: false })
		await edgeButton(wrapper, 'Pick').trigger('click')
		await edgeButton(wrapper, 'Reject').trigger('click')
		expect(decided).toEqual([{ kind: 'flag', flag: 'picked' }, { kind: 'flag', flag: 'rejected' }])

		await edgeButton(wrapper, 'Next').trigger('click')
		expect(wrapper.props('index')).toBe(5)
		await edgeButton(wrapper, 'Undo').trigger('click')
		expect(wrapper.emitted('undo')).toHaveLength(1)
	})

	// spec: LOUPE-002.22
	it('disables Undo in place at the edge with nothing to take back', async () => {
		const { wrapper } = await mountEdges(true, {}, { undoable: false })
		expect(edgeButton(wrapper, 'Undo').attributes('aria-disabled')).toBe('true')
		expect(labels(wrapper, 'left')).toEqual(['Pick', 'Undo'])
	})

	// spec: LOUPE-002.22
	it('hides the edges in the chrome-free mode, as it hides the bar', async () => {
		const { wrapper, root } = await mountEdges()
		await root.trigger('keydown', { key: 'b' })
		expect(wrapper.find('.loupe-edges').exists()).toBe(false)
	})

	// spec: LOUPE-002.22
	it('switches between the bar and the edges as the device turns, on the same photo, undo state and status line', async () => {
		const { wrapper, turn } = await mountEdges(true, {}, { status: { text: 'Rejected IMG_4', failed: false } })
		expect(wrapper.props('index')).toBe(4)
		expect(wrapper.find('.loupe-status-line').text()).toBe('Rejected IMG_4')

		await turn(false)
		expect(wrapper.find('.loupe-bar').exists()).toBe(true)
		expect(wrapper.find('.loupe-edges').exists()).toBe(false)
		expect(wrapper.props('index')).toBe(4)
		expect(wrapper.find('.loupe-status-line').text()).toBe('Rejected IMG_4')
		expect(wrapper.find('.loupe-bar button[aria-label="Undo"]').attributes('aria-disabled')).toBeUndefined()

		await turn(true)
		expect(wrapper.find('.loupe-edges').exists()).toBe(true)
		expect(wrapper.find('.loupe-bar').exists()).toBe(false)
		expect(wrapper.find('.loupe-status-line').text()).toBe('Rejected IMG_4')
	})

	// spec: LOUPE-002.22
	it('keeps the edge buttons of Pick, Unflag, Reject for that setting and in Browse', async () => {
		const flags = await mountEdges(true, { flagButtons: 'pickUnflagReject' })
		expect(flags.wrapper.find('.loupe-edges').exists()).toBe(false)
		expect(flags.wrapper.find('.flag-buttons').exists()).toBe(true)
		const browse = await mountEdges(true, {}, { preset: VIEW_PRESETS.browse })
		expect(browse.wrapper.find('.loupe-edges').exists()).toBe(false)
	})

	// spec: LOUPE-002.32
	it('mirrors the edges: Reject above Next at the left, Pick above Undo at the right', async () => {
		const { wrapper } = await mountEdges(true, { mirrorControls: true })
		expect(labels(wrapper, 'left')).toEqual(['Reject', 'Next'])
		expect(labels(wrapper, 'right')).toEqual(['Pick', 'Undo'])
	})

	// spec: LOUPE-002.32
	it('mirrors the bar: Next, Reject, Undo from the left', async () => {
		const { wrapper } = await mountEdges(false, { mirrorControls: true })
		expect(wrapper.findAll('.loupe-bar button').map((each) => each.attributes('aria-label'))).toEqual(['Next', 'Reject', 'Undo'])
	})

	// spec: LOUPE-002.34
	it.each([
		['Reject at the edge', true, '.loupe-edges', 'Reject', [{ kind: 'flag', flag: 'rejected' }], 4],
		['Pick at the edge', true, '.loupe-edges', 'Pick', [{ kind: 'flag', flag: 'picked' }], 4],
		['Next at the edge', true, '.loupe-edges', 'Next', [], 5],
		['Reject in the bar', false, '.loupe-bar', 'Reject', [{ kind: 'flag', flag: 'rejected' }], 4],
	])('acts on one tap on %s with the overlays idle, showing them only after it', async (_control, landscape, controls, label, intents, index) => {
		const { wrapper, root, scheduler, decided } = await mountEdges(landscape, { autoAdvance: false })
		const idle = () => root.classes('photo-loupe--idle')
		scheduler.fire()
		await wrapper.vm.$nextTick()
		expect(idle()).toBe(true)
		const control = wrapper.find(`${controls} button[aria-label="${label}"]`)

		await control.trigger('pointerdown', { pointerType: 'touch' })
		expect(idle()).toBe(true)
		await control.trigger('pointerup', { pointerType: 'touch' })
		expect(idle()).toBe(true)
		expect(decided).toEqual([])
		await control.trigger('click')

		expect(decided).toEqual(intents)
		expect(wrapper.props('index')).toBe(index)
		expect(idle()).toBe(false)
	})

	// spec: APP-002.10
	it('keeps the tooltip of Pick at the edge and of the Pick toggle to hover and focus, so a slow tap decides', async () => {
		const edges = await mountEdges(true)
		expect(edgeButton(edges.wrapper, 'Pick').attributes()).toHaveProperty('data-tip-hover-only', '')
		expect(edgeButton(edges.wrapper, 'Undo').attributes()).toHaveProperty('data-tip-hover-only', '')
		const bar = await mountEdges(false)
		expect(bar.wrapper.find('button.pick-toggle').attributes()).toHaveProperty('data-tip-hover-only', '')
	})
})
