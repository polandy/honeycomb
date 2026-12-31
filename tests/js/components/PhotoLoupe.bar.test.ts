// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DecisionIntent } from '../../../src/logic/decision-change.ts'
import type { Decision } from '../../../src/logic/decision.ts'
import type { Settings } from '../../../src/logic/settings.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { VIEW_PRESETS } from '../../../src/logic/browse-preset.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { DEFAULT_SETTINGS } from '../../../src/logic/settings.ts'
import { openByTap, resetOpenByTap, secondTapOn } from '../pointer-tap.ts'
import { button, indices, mountLoupe, PICTURES } from './mount-loupe.ts'

enableAutoUnmount(afterEach)
afterEach(resetOpenByTap)

const DOLOMITES = { folder: '2026-10-12 Dolomites', previous: null, next: '2026-10-13 Seiser Alm', decided: 42, total: 120 }
const SERIES = PICTURES.slice(3, 6)
const SERIES_OF = new Map(SERIES.map((picture) => [picture, { key: 4, members: SERIES }] as const))

/** The bar loupe at `index` in the Cull view over decisions that apply every flag it decides, the shown photo painted unless `painted` is false. */
async function mountBar(index: number, props: Record<string, unknown> = {}, settings: Partial<Settings> = {}, painted = true) {
	const decisions = reactive(new Map<number, Decision>())
	const decided: [DecisionIntent, string][] = []
	const mounted = await mountLoupe(index, {}, false, {
		settings: { ...DEFAULT_SETTINGS, ...settings },
		preset: VIEW_PRESETS.cull,
		undoable: false,
		status: null,
		decisionOf: (picture: (typeof PICTURES)[number]) => decisions.get(picture.rendered!.fileId) ?? UNDECIDED,
		onDecide: (intent: DecisionIntent, picture: (typeof PICTURES)[number]) => {
			decided.push([intent, picture.baseName])
			if (intent.kind === 'flag') {
				const before = decisions.get(picture.rendered!.fileId)?.flag
				decisions.set(picture.rendered!.fileId, { ...UNDECIDED, flag: before === intent.flag ? 'unflagged' : intent.flag })
			}
		},
		...props,
	})
	if (painted) {
		await paint(mounted.wrapper)
	}
	return { ...mounted, decided, decisions }
}

/** Fires the load of the shown photo's image, as a painted preview tier does. */
async function paint(wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) {
	const shown = wrapper.findAll('.loupe-stage__image').find((image) => image.attributes('alt') !== '')
	await shown!.trigger('load')
}

const bar = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => wrapper.find('.loupe-bar')
const card = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => wrapper.find('.loupe-end-card')

describe('PhotoLoupe: the bar Undo, Reject, Next', () => {
	// spec: LOUPE-002.37
	it('decides and pages nothing on the second tap of the double tap that opened it, on any control, and acts on the next tap', async () => {
		for (const name of ['Reject', 'Next', 'Pick'] as const) {
			openByTap()
			const { wrapper, decided } = await mountBar(4)
			const control = name === 'Pick' ? wrapper.find('button.pick-toggle') : bar(wrapper).find(`[aria-label="${name}"]`)

			secondTapOn(control.element)
			await flushPromises()
			expect([decided, indices(wrapper)], name).toEqual([[], undefined])

			secondTapOn(control.element)
			await flushPromises()
			expect(decided.length + (indices(wrapper)?.length ?? 0), name).toBeGreaterThan(0)
			wrapper.unmount()
		}
	})

	// spec: LOUPE-002.21
	it('holds Undo, Reject and Next in this order in the Cull view, in place of Pick, Unflag, Reject', async () => {
		const { wrapper } = await mountBar(4)
		expect(bar(wrapper).findAll('button').map((each) => each.attributes('aria-label'))).toEqual(['Undo', 'Reject', 'Next'])
		expect(button(wrapper, 'Unflag').exists()).toBe(false)
		expect(wrapper.find('.flag-buttons').exists()).toBe(false)
		expect(bar(wrapper).findAll('kbd').map((cap) => cap.attributes('data-key'))).toEqual(['X', 'Space'])
	})

	// spec: SETTINGS-001.40
	it('keeps the row Pick, Unflag, Reject and no bar with the setting Pick, Unflag, Reject', async () => {
		const { wrapper } = await mountBar(4, {}, { flagButtons: 'pickUnflagReject' })
		expect(bar(wrapper).exists()).toBe(false)
		expect(button(wrapper, 'Unflag').exists()).toBe(true)
		expect(wrapper.find('.loupe-status-line').exists()).toBe(false)
	})

	it('keeps the row Pick, Unflag, Reject in Browse', async () => {
		const { wrapper } = await mountBar(4, { preset: VIEW_PRESETS.browse })
		expect(bar(wrapper).exists()).toBe(false)
		expect(button(wrapper, 'Unflag').exists()).toBe(true)
	})

	it('keeps the row where the source gives no undo history', async () => {
		const { wrapper } = await mountBar(4, { undoable: null })
		expect(bar(wrapper).exists()).toBe(false)
	})

	it('says whether the bar shows, so the screen routes the flag feedback', async () => {
		const { wrapper } = await mountBar(4)
		expect(wrapper.emitted('barShown')).toEqual([[true]])
		await wrapper.setProps({ settings: { ...DEFAULT_SETTINGS, flagButtons: 'pickUnflagReject' } })
		expect(wrapper.emitted('barShown')).toEqual([[true], [false]])
	})

	// spec: LOUPE-002.6
	it('hides the bar by B', async () => {
		const { wrapper, root } = await mountBar(4)
		await root.trigger('keydown', { key: 'b' })
		expect(bar(wrapper).exists()).toBe(false)
	})

	// spec: LOUPE-002.1
	it('rejects the shown photo by Reject and goes on to the next', async () => {
		const { wrapper, decided } = await mountBar(4)
		await button(wrapper, 'Reject').trigger('click')
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
		expect(indices(wrapper)).toEqual([5])
	})

	// spec: LOUPE-002.23
	it('ends the rating row with a Pick toggle pressed while picked, which picks and then unflags', async () => {
		const { wrapper, decided } = await mountBar(4, {}, { autoAdvance: false })
		const pick = () => wrapper.find('.action-bar__row button.pick-toggle')
		expect(pick().attributes('aria-pressed')).toBe('false')

		await pick().trigger('click')
		expect(pick().attributes('aria-pressed')).toBe('true')
		await pick().trigger('click')

		expect(decided).toEqual([[{ kind: 'flag', flag: 'picked' }, 'IMG_5'], [{ kind: 'flag', flag: 'picked' }, 'IMG_5']])
		expect(pick().attributes('aria-pressed')).toBe('false')
	})

	// spec: LOUPE-002.23
	it('unflags a rejected photo by Reject, pressed while rejected', async () => {
		const { wrapper, decided, decisions } = await mountBar(4)
		decisions.set(5, { ...UNDECIDED, flag: 'rejected' })
		await wrapper.vm.$nextTick()
		expect(button(wrapper, 'Reject').attributes('aria-pressed')).toBe('true')

		await button(wrapper, 'Reject').trigger('click')

		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
		expect(decisions.get(5)?.flag).toBe('unflagged')
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: LOUPE-002.24
	it('shows the next photo by Next, whatever its flag, and decides nothing', async () => {
		const { wrapper, decided, decisions } = await mountBar(4)
		decisions.set(6, { ...UNDECIDED, flag: 'picked' })
		await button(wrapper, 'Next').trigger('click')
		expect(indices(wrapper)).toEqual([5])
		expect(decided).toEqual([])
	})

	// spec: LOUPE-002.25
	it('disables Undo in place with no step to take back, and asks for the undo with one', async () => {
		const { wrapper } = await mountBar(4)
		expect(button(wrapper, 'Undo').attributes('aria-disabled')).toBe('true')

		await wrapper.setProps({ undoable: true })
		await button(wrapper, 'Undo').trigger('click')

		expect(wrapper.emitted('undo')).toHaveLength(1)
	})

	// spec: LOUPE-002.25
	it('takes the key Ctrl+Z through the same undo as the button, and leaves it to the app with no history', async () => {
		const { wrapper } = await mountBar(4, { undoable: true })
		wrapper.vm.hotkeys.undo!()
		expect(wrapper.emitted('undo')).toHaveLength(1)

		const { wrapper: plain } = await mountBar(4, { undoable: null })
		expect(plain.vm.hotkeys).not.toHaveProperty('undo')
	})

	// spec: LOUPE-002.26
	it('shows the status it is given in a polite live region of the status line', async () => {
		const { wrapper } = await mountBar(4, { status: { text: 'Rejected IMG_5', failed: false } })
		const line = wrapper.find('.loupe-status-line')
		expect(line.attributes('role')).toBe('status')
		expect(line.attributes('aria-live')).toBe('polite')
		expect(line.text()).toBe('Rejected IMG_5')
		expect(line.find('button').exists()).toBe(false)
	})

	// spec: LOUPE-002.26, LOUPE-001.42
	it('keeps the empty live region over the photo, outside the header, with no pill before the first flag', async () => {
		const { wrapper } = await mountBar(4, { context: { segments: [{ label: 'Library', to: { kind: 'library' } }], state: null } })
		const line = wrapper.find('.loupe-status-line')
		expect(line.exists()).toBe(true)
		expect(line.text()).toBe('')
		expect(line.element.children).toHaveLength(0)
		expect(line.element.closest('.photo-loupe__main')).not.toBeNull()
		const top = wrapper.find('.photo-loupe__top')
		expect(Array.from(top.element.children).map((child) => child.tagName)).toEqual(['HEADER'])
		expect(top.find('header .loupe-context').exists()).toBe(true)
		await top.find('.loupe-context__segment').trigger('click')
		expect(wrapper.emitted('openContext')).toEqual([[{ kind: 'library' }]])
	})

	// spec: LOUPE-002.26
	it('shows a message as the pill', async () => {
		const { wrapper } = await mountBar(4, { status: { text: 'Rejected IMG_5', failed: false } })
		const pill = wrapper.find('.loupe-status-line .loupe-status-line__pill')
		expect(pill.text()).toBe('Rejected IMG_5')
		expect(pill.classes()).not.toContain('loupe-status-line__pill--failed')
	})

	// spec: LOUPE-002.29, LOUPE-002.26
	it('offers Try again on a status that was not saved', async () => {
		const { wrapper } = await mountBar(4, { status: { text: 'Not saved: IMG_5', failed: true } })
		expect(wrapper.find('.loupe-status-line__pill').classes()).toContain('loupe-status-line__pill--failed')
		const retry = wrapper.find('.loupe-status-line__pill button')
		expect(retry.text()).toBe('Try again')
		await retry.trigger('click')
		expect(wrapper.emitted('retry')).toHaveLength(1)
	})

	// spec: LOUPE-002.28
	it('ignores X until a preview tier of the photo painted, Next works either way', async () => {
		const { wrapper, root, decided } = await mountBar(4, {}, {}, false)
		await root.trigger('keydown', { key: 'x' })
		expect(decided).toEqual([])

		await paint(wrapper)
		await root.trigger('keydown', { key: 'x' })
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])

		await button(wrapper, 'Next').trigger('click')
		await button(wrapper, 'Reject').trigger('click')
		expect(decided).toHaveLength(1)
		await button(wrapper, 'Next').trigger('click')
		expect(indices(wrapper)).toEqual([5, 6, 7])
	})

	// spec: LOUPE-002.35
	it('rejects the photo once it paints when Reject was clicked before, and only once', async () => {
		const { wrapper, decided } = await mountBar(4, {}, {}, false)
		await button(wrapper, 'Reject').trigger('click')
		expect(decided).toEqual([])

		await paint(wrapper)
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
	})

	// spec: LOUPE-002.35
	it('drops a waiting Reject when the loupe goes on to another photo first', async () => {
		const { wrapper, decided } = await mountBar(4, {}, {}, false)
		await button(wrapper, 'Reject').trigger('click')
		await button(wrapper, 'Next').trigger('click')
		await paint(wrapper)
		expect(decided).toEqual([])
	})

	// spec: LOUPE-002.18
	it('disables Reject and Pick on a read-only photo, Next works', async () => {
		const { wrapper } = await mountBar(4, { writabilityOf: () => 'readOnly' })
		expect(button(wrapper, 'Reject').attributes('aria-disabled')).toBe('true')
		expect(wrapper.find('button.pick-toggle').attributes('aria-disabled')).toBe('true')
		expect(button(wrapper, 'Next').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: LOUPE-002.27
	it('reserves the series slot on a photo outside a series and shows the button inside one', async () => {
		const { wrapper } = await mountBar(0, { seriesOf: SERIES_OF })
		const slot = () => wrapper.find('.photo-loupe__series-slot')
		expect(slot().exists()).toBe(true)
		expect(slot().attributes('aria-hidden')).toBe('true')
		expect(slot().find('button').exists()).toBe(false)

		await wrapper.setProps({ index: 4 })

		expect(slot().attributes('aria-hidden')).toBeUndefined()
		expect(slot().find('button').text()).toBe('Pick this, reject the rest')
	})

	// spec: LOUPE-002.33
	it('offers Reject the rest in the series slot beside Pick this, reject the rest and asks for it without moving the slot', async () => {
		const { wrapper } = await mountBar(0, { seriesOf: SERIES_OF })
		await wrapper.setProps({ index: 4 })
		const slot = wrapper.find('.photo-loupe__series-slot')

		expect(slot.findAll('button').map((each) => each.text())).toEqual(['Pick this, reject the rest', 'Reject the rest'])
		await slot.findAll('button')[1]!.trigger('click')
		expect(wrapper.emitted('rejectRest')).toHaveLength(1)
		expect(wrapper.emitted('pickRest')).toBeUndefined()
	})

	// spec: LOUPE-002.30
	it('opens the end card by Next on the last photo and disables Reject, Next and Pick in place, Undo returning to the photo', async () => {
		const { wrapper } = await mountBar(9, { folderEnd: DOLOMITES, undoable: true })
		await button(wrapper, 'Next').trigger('click')

		expect(card(wrapper).exists()).toBe(true)
		expect(['Reject', 'Next'].map((label) => button(wrapper, label).attributes('aria-disabled'))).toEqual(['true', 'true'])
		expect(wrapper.find('button.pick-toggle').attributes('aria-disabled')).toBe('true')
		expect(button(wrapper, 'Undo').attributes('aria-disabled')).toBeUndefined()

		await button(wrapper, 'Undo').trigger('click')

		expect(card(wrapper).exists()).toBe(false)
		expect(wrapper.emitted('undo')).toHaveLength(1)
	})

	// spec: LOUPE-002.30
	it('opens the end card by a reject of the last photo', async () => {
		const { wrapper, decided } = await mountBar(9, { folderEnd: DOLOMITES })
		await button(wrapper, 'Reject').trigger('click')
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_10']])
		expect(card(wrapper).exists()).toBe(true)
	})

	it('stays on the last photo by Next where no end card is offered', async () => {
		const { wrapper } = await mountBar(9)
		await button(wrapper, 'Next').trigger('click')
		expect(indices(wrapper)).toBeUndefined()
		expect(card(wrapper).exists()).toBe(false)
	})
})

describe('the title row over the bar loupe', () => {
	const TALLY = { rejected: 22, picked: 1, total: 120 }

	// spec: LOUPE-001.40
	it('reads the position and the flags of the open folder set in Cull', async () => {
		const { wrapper } = await mountBar(2, { flagCounts: TALLY })

		expect(wrapper.find('.loupe-title-row__count').text()).toBe('3 of 10')
		expect(wrapper.find('.loupe-title-row__flags').text()).toBe('22 rejected · 1 picked')
		expect(wrapper.text()).not.toMatch(/of \d+ decided/)
	})

	// spec: LOUPE-001.40
	it('reads the flags in Cull with any flag buttons layout', async () => {
		const { wrapper } = await mountBar(2, { flagCounts: TALLY }, { flagButtons: 'pickUnflagReject' })

		expect(wrapper.find('.loupe-bar').exists()).toBe(false)
		expect(wrapper.find('.loupe-title-row__flags').text()).toBe('22 rejected · 1 picked')
	})

	// spec: LOUPE-001.40
	it('leaves Browse as it was, with no flags in the title row', async () => {
		const { wrapper } = await mountBar(2, { flagCounts: TALLY, preset: VIEW_PRESETS.browse })

		expect(wrapper.find('.loupe-title-row__flags').exists()).toBe(false)
	})

	// spec: LOUPE-001.38
	it('keeps counting results over a search, without flags', async () => {
		const { wrapper } = await mountBar(6, { flagCounts: TALLY, results: { query: 'a', running: false } })

		expect(wrapper.find('.loupe-title-row__count').text()).toBe('7 / 10 results')
		expect(wrapper.find('.loupe-title-row__flags').exists()).toBe(false)
	})
})

describe('PhotoLoupe: an empty view', () => {
	const EMPTY = { pictures: [], undoable: true }

	/** The bar loupe on a view without photos. */
	const mountEmpty = (props: Record<string, unknown> = {}, settings: Partial<Settings> = {}) => mountBar(0, { ...EMPTY, ...props }, settings, false)

	// spec: LOUPE-002.31
	it('reads that the folder has no photos, counts none and keeps the bar with only Undo enabled', async () => {
		const { wrapper } = await mountEmpty()

		const state = wrapper.find('.loupe-empty')
		expect(state.text()).toContain('No photos in this folder')
		expect(state.text()).toContain('Nothing to cull here. The controls stay in place and are off.')
		await state.findAll('button').find((each) => each.text() === 'Back to the grid')!.trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
		expect(wrapper.find('.loupe-title-row__count').text()).toBe('0 photos')
		expect(wrapper.find('.loupe-stage').exists()).toBe(false)
		expect(bar(wrapper).findAll('button').map((each) => [each.attributes('aria-label'), each.attributes('aria-disabled') === 'true'])).toEqual([['Undo', false], ['Reject', true], ['Next', true]])
		expect(wrapper.find('button.pick-toggle').attributes('aria-disabled')).toBe('true')

		await button(wrapper, 'Undo').trigger('click')
		expect(wrapper.emitted('undo')).toHaveLength(1)
	})

	// spec: LOUPE-002.31
	it('decides, goes on and opens nothing by click or key', async () => {
		const { wrapper, decided } = await mountEmpty()
		await button(wrapper, 'Reject').trigger('click')
		await button(wrapper, 'Next').trigger('click')

		for (const key of ['x', 'p', 'u', '3', ' ', 'ArrowRight', 'ArrowLeft', 'End', 'z', 't', 'c', 'i']) {
			document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
		}
		await flushPromises()

		expect(decided).toEqual([])
		expect(indices(wrapper)).toBeUndefined()
		expect(wrapper.emitted('tag')).toBeUndefined()
		expect(wrapper.emitted('toast')).toBeUndefined()
		expect(card(wrapper).exists()).toBe(false)
		expect(wrapper.find('.loupe-info').exists()).toBe(false)
	})

	// spec: LOUPE-002.31
	it('takes no tags, rating or Keep RAW from the greyed rating row', async () => {
		const { wrapper, decided } = await mountEmpty()
		const greyed = wrapper.findAll('.action-bar button[aria-disabled="true"]')
		expect(greyed.map((each) => each.text())).toContain('Tags')

		for (const each of greyed) {
			await each.trigger('click')
		}

		expect(wrapper.emitted('tag')).toBeUndefined()
		expect(decided).toEqual([])
	})

	// spec: LOUPE-002.31
	it('greys the flag buttons of the other layout too', async () => {
		const { wrapper } = await mountEmpty({}, { flagButtons: 'pickUnflagReject' })

		expect(button(wrapper, 'Pick').attributes('aria-disabled')).toBe('true')
		expect(button(wrapper, 'Reject').attributes('aria-disabled')).toBe('true')
	})

	// spec: LOUPE-002.31
	it('shows the photo again once the view has one', async () => {
		const { wrapper } = await mountEmpty()

		await wrapper.setProps({ pictures: PICTURES.slice(0, 1) })
		await flushPromises()
		await paint(wrapper)

		expect(wrapper.find('.loupe-empty').exists()).toBe(false)
		expect(button(wrapper, 'Reject').attributes('aria-disabled')).not.toBe('true')
	})
})
