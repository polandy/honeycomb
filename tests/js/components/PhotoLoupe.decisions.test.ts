import type { ViewPreset } from '../../../src/logic/browse-preset.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DecisionIntent } from '../../../src/logic/decision-change.ts'
import type { Decision } from '../../../src/logic/decision.ts'
import type { Settings } from '../../../src/logic/settings.ts'
import type { Toast } from '../../../src/shared/toast.ts'
import type { PICTURES } from './mount-loupe.ts'

import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { VIEW_PRESETS } from '../../../src/logic/browse-preset.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { DEFAULT_SETTINGS } from '../../../src/logic/settings.ts'
import { pointer } from './loupe-pointer.ts'
import { button, indices, menuItem, mountLoupe } from './mount-loupe.ts'

/** The loupe at `index` over decisions by file id that apply every flag it decides, as the cull does, except on a read-only picture. */
async function mountDeciding(index: number, flags: Record<number, Decision['flag']> = {}, settings: Partial<Settings> = {}, readOnly: readonly string[] = [], preset: ViewPreset = VIEW_PRESETS.cull) {
	const decisions = reactive(new Map(Object.entries(flags).map(([fileId, flag]) => [Number(fileId), { ...UNDECIDED, flag }])))
	const decided: [DecisionIntent, string][] = []
	const mounted = await mountLoupe(index, {}, false, {
		settings: { ...DEFAULT_SETTINGS, ...settings },
		preset,
		writabilityOf: (picture: (typeof PICTURES)[number]) => (readOnly.includes(picture.baseName) ? 'readOnly' : 'writable'),
		decisionOf: (picture: (typeof PICTURES)[number]) => decisions.get(picture.rendered!.fileId) ?? UNDECIDED,
		onDecide: (intent: DecisionIntent, picture: (typeof PICTURES)[number]) => {
			decided.push([intent, picture.baseName])
			if (intent.kind === 'flag' && !readOnly.includes(picture.baseName)) {
				decisions.set(picture.rendered!.fileId, { ...UNDECIDED, flag: intent.flag })
			}
		},
	})
	return { ...mounted, decided }
}

enableAutoUnmount(afterEach)

describe('PhotoLoupe: decisions', () => {
	// spec: LOUPE-002.1
	it('decides the shown picture by its flag buttons and moves on to the next undecided picture', async () => {
		const { wrapper, decided } = await mountDeciding(4, { 6: 'picked' })
		expect(button(wrapper, 'Unflag').attributes('aria-pressed')).toBe('true')

		await button(wrapper, 'Reject').trigger('click')

		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
		expect(indices(wrapper)).toEqual([6])
	})

	// spec: LOUPE-002.2
	it('stays on the picture after a rating, a label, Keep RAW or Unflag', async () => {
		const { wrapper, decided } = await mountDeciding(4, { 5: 'picked' })
		expect(button(wrapper, 'Pick').attributes('aria-pressed')).toBe('true')

		await button(wrapper, 'Rate 3 stars').trigger('click')
		await button(wrapper, 'Unflag').trigger('click')

		expect(decided.map(([intent]) => intent.kind)).toEqual(['rating', 'flag'])
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: LOUPE-002.3
	it('stays when no undecided picture follows', async () => {
		const { wrapper } = await mountDeciding(8, { 10: 'rejected' })
		await button(wrapper, 'Pick').trigger('click')
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: LOUPE-002.18
	it('greys the decisions and Tags of a read-only picture, where a swipe changes nothing, and not of a rateable one', async () => {
		const controls = ['Pick', 'Reject', 'Unflag', 'Rate 3 stars', 'Colour label', 'Tags']
		const { wrapper } = await mountDeciding(4, {}, {}, ['IMG_5'])
		const stage = wrapper.find('.loupe-stage')

		expect(controls.map((label) => button(wrapper, label).attributes('aria-disabled'))).toEqual(controls.map(() => 'true'))
		await pointer(stage, 'pointerdown', { x: 500, y: 400, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, y: 100, time: 100 })
		await pointer(stage, 'pointerup', { x: 500, y: 100, time: 100 })
		expect(indices(wrapper)).toBeUndefined()
		expect(button(wrapper, 'Unflag').attributes('aria-pressed')).toBe('true')

		await wrapper.setProps({ index: 5 })
		expect(controls.map((label) => button(wrapper, label).attributes('aria-disabled'))).toEqual(controls.map(() => undefined))
	})

	// spec: LOUPE-002.4
	it('picks by a swipe up and rejects by a swipe down', async () => {
		const { wrapper, decided } = await mountDeciding(4)
		const stage = wrapper.find('.loupe-stage')
		for (const [from, to, time] of [[100, 400, 0], [400, 100, 1000]] as const) {
			await pointer(stage, 'pointerdown', { x: 500, y: from, time })
			await pointer(stage, 'pointermove', { x: 500, y: to, time: time + 100 })
			await pointer(stage, 'pointerup', { x: 500, y: to, time: time + 100 })
		}
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5'], [{ kind: 'flag', flag: 'picked' }, 'IMG_6']])
		expect(indices(wrapper)).toEqual([5, 6])
	})

	// spec: LOUPE-002.6
	it('hides the flag buttons by their toggle, keeps the choice and says how to decide and to show them again', async () => {
		const { wrapper } = await mountDeciding(4)
		await menuItem(wrapper, 'Show flag buttons').trigger('click')

		expect(wrapper.find('.flag-buttons').exists()).toBe(false)
		expect(wrapper.emitted('updateSettings')).toEqual([[{ flagButtonsShown: false }]])
		const hidden = (wrapper.emitted('toast') as [Toast][])[0]![0]
		expect(hidden.message).toBe('Flag buttons hidden · swipe to decide, the flag at the top shows them')
		expect(hidden.action!.label).toBe('Show')

		hidden.action!.run()
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.flag-buttons').exists()).toBe(true)
		expect(wrapper.emitted('updateSettings')!.at(-1)).toEqual([{ flagButtonsShown: true }])
	})

	// spec: LOUPE-002.6
	it('says when the flag buttons are shown again and starts with them hidden when they were', async () => {
		const { wrapper } = await mountDeciding(4, {}, { flagButtonsShown: false })
		expect(wrapper.find('.flag-buttons').exists()).toBe(false)
		expect((menuItem(wrapper, 'Show flag buttons').element as HTMLInputElement).checked).toBe(false)

		await menuItem(wrapper, 'Show flag buttons').trigger('click')

		expect(wrapper.find('.flag-buttons').exists()).toBe(true)
		expect(wrapper.emitted('toast')).toEqual([[{ message: 'Flag buttons shown', action: null }]])
	})

	// spec: LOUPE-002.6
	it('decides by the keys with the flag buttons hidden', async () => {
		const { wrapper, root, decided } = await mountDeciding(4, {}, { flagButtonsShown: false, autoAdvance: false })
		expect(wrapper.find('.flag-buttons').exists()).toBe(false)
		await root.trigger('keydown', { key: 'p' })
		await root.trigger('keydown', { key: 'x' })
		expect(decided).toEqual([[{ kind: 'flag', flag: 'picked' }, 'IMG_5'], [{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
	})

	// spec: LOUPE-002.5
	it('swipes as the settings say and stays on the photo with auto-advance off', async () => {
		const { wrapper, decided } = await mountDeciding(4, {}, { swipes: { up: null, down: 'picked' }, autoAdvance: false })
		const stage = wrapper.find('.loupe-stage')
		for (const [from, to, time] of [[400, 100, 0], [100, 400, 1000]] as const) {
			await pointer(stage, 'pointerdown', { x: 500, y: from, time })
			await pointer(stage, 'pointermove', { x: 500, y: to, time: time + 100 })
			await pointer(stage, 'pointerup', { x: 500, y: to, time: time + 100 })
		}
		await button(wrapper, 'Reject').trigger('click')

		expect(decided).toEqual([[{ kind: 'flag', flag: 'picked' }, 'IMG_5'], [{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: BROWSE-002.7, LOUPE-002.19, SETTINGS-001.39
	it('stays on the picture after Pick in Browse with auto-advance on, and moves on in Cull', async () => {
		const browse = await mountDeciding(3, {}, { autoAdvance: true }, [], VIEW_PRESETS.browse)
		await button(browse.wrapper, 'Pick').trigger('click')
		expect(browse.decided).toEqual([[{ kind: 'flag', flag: 'picked' }, 'IMG_4']])
		expect(indices(browse.wrapper)).toBeUndefined()

		const cull = await mountDeciding(3, {}, { autoAdvance: true })
		await button(cull.wrapper, 'Pick').trigger('click')
		expect(indices(cull.wrapper)).toEqual([4])
	})

	// spec: BROWSE-002.8
	it('decides and goes on by Shift in Browse', async () => {
		const { wrapper, root, decided } = await mountDeciding(3, {}, { autoAdvance: true }, [], VIEW_PRESETS.browse)
		await root.trigger('keydown', { key: 'X', shiftKey: true })
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_4']])
		expect(indices(wrapper)).toEqual([4])
	})

	// spec: BROWSE-002.9
	it('rates by a digit with Caps Lock on and goes to the next photo in Browse', async () => {
		const { wrapper, root, decided } = await mountDeciding(3, {}, {}, [], VIEW_PRESETS.browse)
		const event = new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true })
		event.getModifierState = (key: string) => key === 'CapsLock'
		root.element.dispatchEvent(event)
		expect(decided).toEqual([[{ kind: 'rating', rating: 3 }, 'IMG_4']])
		expect(indices(wrapper)).toEqual([4])
	})

	// spec: BROWSE-002.11, LOUPE-002.20
	it('keeps the flag on a vertical swipe in Browse, says so, and hints at no swipe', async () => {
		const { wrapper, decided } = await mountDeciding(4, {}, {}, [], VIEW_PRESETS.browse)
		const stage = wrapper.find('.loupe-stage')
		await pointer(stage, 'pointerdown', { x: 500, y: 400, time: 0 })
		await pointer(stage, 'pointermove', { x: 500, y: 100, time: 100 })
		await pointer(stage, 'pointerup', { x: 500, y: 100, time: 100 })

		expect(decided).toEqual([])
		expect(wrapper.emitted('toast')).toEqual([[{ message: 'Swipe up/down decides only in the Cull view. Use the buttons below.', action: null }]])
		expect(wrapper.findComponent({ name: 'LoupeStage' }).props('swipes')).toEqual({ up: null, down: null })
	})

	// spec: LOUPE-002.6
	it('hides the flag buttons by B and names the key that shows them', async () => {
		const { wrapper, root } = await mountDeciding(4)
		await root.trigger('keydown', { key: 'b' })
		expect(wrapper.find('.flag-buttons').exists()).toBe(false)
		expect((wrapper.emitted('toast') as [Toast][])[0]![0].message).toBe('Flag buttons hidden · B shows them')
		await root.trigger('keydown', { key: 'b' })
		expect(wrapper.find('.flag-buttons').exists()).toBe(true)
	})

	// spec: LOUPE-002.7
	it('hides its decision controls in chrome-free mode', async () => {
		const { wrapper, root } = await mountDeciding(4)
		await root.trigger('keydown', { key: 'Tab' })
		expect(wrapper.find('.action-bar').exists()).toBe(false)
	})
})

describe('PhotoLoupe: decision keys', () => {
	// spec: KEYS-001.2
	it('flags by P, X and U and moves on as a flag button does', async () => {
		const { wrapper, root, decided } = await mountDeciding(4)
		await root.trigger('keydown', { key: 'u' })
		await root.trigger('keydown', { key: 'x' })
		expect(decided).toEqual([[{ kind: 'flag', flag: 'unflagged' }, 'IMG_5'], [{ kind: 'flag', flag: 'rejected' }, 'IMG_5']])
		expect(indices(wrapper)).toEqual([5])
	})

	// spec: KEYS-001.4
	it('goes to the next photo after Shift and a flag only when the flag did not move already', async () => {
		const { wrapper, root, decided } = await mountDeciding(4, { 6: 'picked' })
		await root.trigger('keydown', { key: 'X', shiftKey: true })
		await root.trigger('keydown', { key: 'U', shiftKey: true })
		expect(decided).toEqual([[{ kind: 'flag', flag: 'rejected' }, 'IMG_5'], [{ kind: 'flag', flag: 'unflagged' }, 'IMG_7']])
		expect(indices(wrapper)).toEqual([6, 7])
	})

	// spec: KEYS-001.4
	it('rates by a digit with Caps Lock on and goes to the next photo', async () => {
		const { wrapper, root, decided } = await mountDeciding(4)
		const event = new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true })
		event.getModifierState = (key: string) => key === 'CapsLock'
		root.element.dispatchEvent(event)
		expect(decided).toEqual([[{ kind: 'rating', rating: 3 }, 'IMG_5']])
		expect(indices(wrapper)).toEqual([5])
	})

	// spec: KEYS-001.4
	it('rates by Shift and a digit on the last photo and stays there', async () => {
		const { wrapper, root, decided } = await mountDeciding(9)
		await root.trigger('keydown', { key: '#', code: 'Digit3', shiftKey: true })
		expect(decided).toEqual([[{ kind: 'rating', rating: 3 }, 'IMG_10']])
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: KEYS-001.3
	it('steps the shown rating by ] and [', async () => {
		const decided: DecisionIntent[] = []
		const { root } = await mountLoupe(4, {}, false, {
			decisionOf: () => ({ ...UNDECIDED, rating: 2 }),
			onDecide: (intent: DecisionIntent) => decided.push(intent),
		})
		await root.trigger('keydown', { key: ']' })
		await root.trigger('keydown', { key: '[' })
		expect(decided).toEqual([{ kind: 'rating', rating: 3 }, { kind: 'rating', rating: 1 }])
	})

	// spec: TAGS-003.1, TAGS-003.2
	it('opens the tag entry for the shown photo by T and by Tags', async () => {
		const { wrapper } = await mountLoupe(2)

		wrapper.vm.hotkeys.tag!()
		await wrapper.find('.action-bar__tags').trigger('click')

		expect(wrapper.emitted('tag')!.map(([picture]) => (picture as (typeof PICTURES)[number]).baseName)).toEqual(['IMG_3', 'IMG_3'])
	})
})
