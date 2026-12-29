// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Flag } from '../../../src/logic/decision.ts'
import type { LookalikeAnswer } from '../../../src/logic/lookalikes.ts'
import type { LookalikeState } from '../../../src/loupe/loupe-lookalikes.ts'
import type { FlagsPhase } from '../../../src/loupe/use-lookalike-flags.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeLookalikeGroup from '../../../src/components/LoupeLookalikeGroup.vue'
import { XMP_LOOKUP } from '../../../src/edit/thumb-edits.ts'
import { isLookalikeAnswer } from '../../../src/logic/lookalikes.ts'
import { FLAGS_PHASE } from '../../../src/loupe/use-lookalike-flags.ts'
import { exposed, fakeEditContext, photo, writeOf } from '../edit/edit-fakes.ts'
import { mountWithEdit, withFrames } from '../edit/mount-edit.ts'
import { DialogStub } from './stubs.ts'

const FILE = { fileId: 12, name: 'IMG_1.jpg', size: 10, etag: 'e12', role: 'rendered' }
const COPY = { lead: 12, folder: 'Photos/2026/Italy/Day 3', files: [FILE], width: 6000, height: 4000, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: null, colourLabel: null, tags: [], locked: false, kept: null, kind: 'trip' }
const GROUP = {
	id: 'g',
	tier: 'exact',
	status: 'clear',
	reason: null,
	keeper: 0,
	rule: 'pair',
	savedBytes: 20,
	copies: [
		COPY,
		{ ...COPY, lead: 13, folder: 'Photos/Backup/Phone import/2026-08', files: [{ ...FILE, fileId: 13 }], kind: 'backup' },
		{ ...COPY, lead: 14, folder: 'Photos/Best of Italy', files: [{ ...FILE, fileId: 14 }], kind: 'selection', locked: true },
	],
}
const SIMILAR = { fileId: 20, name: 'IMG_2.jpg', folder: 'Photos/2026/Italy/Day 3', bits: 3, offset: 4, series: true, kind: 'trip', locked: false, done: false, part: 'own', etag: 'e20', members: [20] }
const SCOPE = { own: { folders: 1, photos: 1208 }, siblings: { folders: 11, photos: 9412 }, parent: { folders: 1, photos: 37 } }
const ANSWER = {
	fileId: 12,
	lead: 12,
	copies: GROUP,
	notChecked: 0,
	similar: [
		SIMILAR,
		{ ...SIMILAR, fileId: 21, name: 'IMG_3.jpg', bits: 6, offset: -240, series: false, folder: 'Photos/2026/Italy/Day 2', part: 'siblings', done: true, etag: 'e21' },
		{ ...SIMILAR, fileId: 22, name: 'IMG_4.jpg', bits: 9, offset: null, series: false, folder: 'Photos/2026/Italy', part: 'parent', kind: 'selection', locked: true, etag: 'e22' },
	],
	notCompared: 0,
	unreadable: 0,
	scope: SCOPE,
}
const ALL = { own: true, siblings: true, parent: true }
const PHOTO = { fileId: 12, name: 'IMG_1.jpg', folder: '/Photos/2026/Italy/Day 3', preview: '/preview/12' }

/** The look-up answered `answer`, which must have at least the chip's shape. */
function ready(answer: unknown = ANSWER): LookalikeState<LookalikeAnswer> {
	if (!isLookalikeAnswer(answer)) {
		throw new TypeError('The test answer lacks the chip\'s shape.')
	}
	return { phase: 'ready', answer }
}

const READY_FLAGS = { phase: FLAGS_PHASE.READY, flagOf: (): Flag => 'unflagged' }

function mountGroup(state: LookalikeState<LookalikeAnswer> = ready(), scope = ALL, flags: { phase: FlagsPhase, flagOf: (fileId: number) => Flag } = READY_FLAGS) {
	return mount(LoupeLookalikeGroup, {
		attachTo: document.body,
		props: { state, photo: PHOTO, scope, previewOf: (fileId: number, etag: string) => `/preview/${fileId}/${etag}`, flags },
		global: { stubs: { NcDialog: DialogStub } },
	})
}

const cards = (wrapper: ReturnType<typeof mountGroup>) => wrapper.findAll('[data-similar-card]')
const rows = (wrapper: ReturnType<typeof mountGroup>) => wrapper.findAll('[data-duplicate-copy]')
const buttonNamed = (wrapper: ReturnType<typeof mountGroup>, name: string) => wrapper.findAll('button').find((button) => button.text() === name)

enableAutoUnmount(afterEach)

describe('LoupeLookalikeGroup', () => {
	// spec: LOUPE-005.6
	it('opens on the full stage, named after the shown photo, and goes back by its button', async () => {
		const wrapper = mountGroup()
		const dialog = wrapper.find('[role="dialog"]')

		expect(dialog.attributes('name')).toBe('Copies and similar · IMG_1.jpg')
		expect(dialog.attributes('data-size')).toBe('full')
		expect(dialog.attributes('data-container')).toBe('.photo-loupe')
		await buttonNamed(wrapper, 'Back to the photo')!.trigger('click')

		expect(wrapper.emitted('backToPhoto')).toHaveLength(1)
	})

	// spec: LOUPE-005.6
	it('closes on S, but not on S with a modifier or typed into a field', async () => {
		const wrapper = mountGroup()

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }))
		expect(wrapper.emitted('backToPhoto')).toBeUndefined()
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }))

		expect(wrapper.emitted('backToPhoto')).toHaveLength(1)
	})

	// spec: LOUPE-005.7
	it.each([['waiting'], ['checking']] as const)('shows the progress bar while the look-up is %s', (phase) => {
		const wrapper = mountGroup({ phase })
		const bar = wrapper.find('[role="progressbar"]')

		expect(bar.attributes('aria-label')).toBe('Checking for copies and similar photos')
		expect(wrapper.text()).toContain('Checking…')
		expect(cards(wrapper)).toHaveLength(0)
	})

	// spec: LOUPE-005.7
	it('says the check failed and asks again on Try again', async () => {
		const wrapper = mountGroup({ phase: 'failed' })

		expect(wrapper.text()).toContain('The check failed.')
		await buttonNamed(wrapper, 'Try again')!.trigger('click')

		expect(wrapper.emitted('retry')).toHaveLength(1)
	})

	// spec: LOUPE-005.7
	it('takes an answer without the group\'s fields for a failed check, with nothing to try again', () => {
		const wrapper = mountGroup(ready({ copies: null, similar: [{ fileId: 3 }] }))

		expect(wrapper.text()).toContain('The check failed.')
		expect(buttonNamed(wrapper, 'Try again')).toBeUndefined()
	})

	// spec: LOUPE-005.7
	it('says nothing was found, with no section', () => {
		const wrapper = mountGroup(ready({ ...ANSWER, copies: null, similar: [] }))

		expect(wrapper.text()).toContain('No copies or similar photos found.')
		expect(wrapper.findAll('h3')).toHaveLength(0)
	})

	// spec: LOUPE-005.7
	it('names the folders it could not read and the photos not compared yet', () => {
		const wrapper = mountGroup(ready({ ...ANSWER, unreadable: 2, notCompared: 145 }))

		expect(wrapper.text()).toContain('2 folders could not be read. The rest is shown.')
		expect(wrapper.text()).toContain('145 photos not compared yet.')
		expect(mountGroup().text()).not.toContain('could not be read')
		expect(mountGroup().text()).not.toContain('not compared yet')
	})

	// spec: LOUPE-005.26
	it('offers Compare them with the folders to queue, busy while queuing, and says it is comparing while the run goes', async () => {
		const answer = ready({ ...ANSWER, notCompared: 145, unhashedFolders: ['/Photos/a', '/Photos/b'] })
		const wrapper = mountGroup(answer)
		const note = () => wrapper.find('[data-lookalike-compare]')

		expect(note().text()).toContain('145 photos not compared yet.')
		await note().find('button').trigger('click')
		expect(wrapper.emitted('compare')).toEqual([[['/Photos/a', '/Photos/b']]])
		await wrapper.setProps({ comparing: 'queuing' })
		expect(note().find('button').text()).toBe('Queuing…')
		expect(note().find('button').attributes('aria-disabled')).toBe('true')
		await wrapper.setProps({ comparing: 'running' })
		expect(note().text()).toContain('Comparing 145 photos on the server.')
		expect(note().find('button').exists()).toBe(false)
	})

	// spec: LOUPE-005.27
	it('says the comparison could not start and keeps the button for another try', async () => {
		const wrapper = mountGroup(ready({ ...ANSWER, notCompared: 3, unhashedFolders: ['/Photos/a'] }))

		await wrapper.setProps({ comparing: 'failed' })

		expect(wrapper.find('[role="alert"]').text()).toBe('Could not start the comparison. Try again.')
		expect(wrapper.find('[data-lookalike-compare] button').text()).toBe('Compare them')
	})

	// spec: LOUPE-005.26
	it('offers no button where no folder can be queued', () => {
		const wrapper = mountGroup(ready({ ...ANSWER, notCompared: 3 }))

		expect(wrapper.text()).toContain('3 photos not compared yet.')
		expect(wrapper.find('[data-lookalike-compare] button').exists()).toBe(false)
	})

	// spec: LOUPE-005.8
	it('lists the copies as the duplicate rows: kind and verdict in words, the shown photo marked, the path in full in its name', () => {
		const wrapper = mountGroup()

		expect(wrapper.find('[data-lookalike-copies] h3').text()).toBe('Copies (2)')
		expect(rows(wrapper).map((row) => row.attributes('data-verdict'))).toEqual(['keep', 'remove', 'locked'])
		expect(rows(wrapper)[0]!.text()).toContain('This photo')
		expect(rows(wrapper)[1]!.text()).not.toContain('This photo')
		expect(rows(wrapper).map((row) => row.find('[data-copy-kind]').text())).toEqual(['Trip', 'Backup', 'Selection folder'])
		expect(rows(wrapper)[2]!.text()).toContain('Locked: selection folder')
		const path = rows(wrapper)[1]!.find('.path-text')
		expect(path.attributes('title')).toBe('Photos/Backup/Phone import/2026-08/IMG_1.jpg')
		expect(path.find('[data-path-full]').text()).toBe('Photos/Backup/Phone import/2026-08/IMG_1.jpg')
		expect(rows(wrapper)[1]!.find('img').attributes('src')).toBe('/preview/13/e12')
		expect(rows(wrapper)[0]!.findAll('button')).toHaveLength(0)
	})

	// spec: LOUPE-005.9
	it('shows the shown photo first, then each similar photo with its closeness, offset and marks in words', () => {
		const wrapper = mountGroup()
		const all = cards(wrapper)

		expect(wrapper.find('[data-lookalike-similar] h3').text()).toBe('Similar (3)')
		expect(wrapper.find('[data-lookalike-similar]').text()).toContain('Looks alike, at most 10 of 64 bits, in the chosen folders.')
		expect(all).toHaveLength(4)
		expect(all[0]!.text()).toContain('This photo')
		expect(all[0]!.find('img').attributes('src')).toBe('/preview/12')
		expect(all[1]!.text()).toContain('IMG_2.jpg')
		expect(all[1]!.text()).toContain('Almost the same · +4 s')
		expect(all[1]!.text()).toContain('Series')
		expect(all[1]!.find('img').attributes('src')).toBe('/preview/20/e20')
		expect(all[2]!.text()).toContain('Very close · −4 min')
		expect(all[2]!.text()).toContain('In a done folder')
		expect(all[2]!.text()).not.toContain('Series')
		expect(all[3]!.text()).toContain('Close')
		expect(all[3]!.text()).toContain('Locked: selection folder')
		expect(all[3]!.attributes('aria-label')).toBe('IMG_4.jpg, Photos/2026/Italy, Close, Locked: selection folder')
		expect(all[3]!.findAll('button')).toHaveLength(0)
	})

	// spec: LOUPE-005.10
	it('shows the three scope chips with their counts, pressed when on, and reports a switch', async () => {
		const wrapper = mountGroup(ready(), { own: true, siblings: false, parent: true })
		const chips = wrapper.findAll('[data-scope-part]')

		expect(chips.map((chip) => chip.text())).toEqual(['This folder (1,208)', 'Sibling folders (11 · 9,412)', 'Parent folder (37)'])
		expect(chips.map((chip) => chip.attributes('aria-pressed'))).toEqual(['true', 'false', 'true'])
		expect(cards(wrapper).map((card) => card.attributes('data-similar-card'))).toEqual(['12', '20', '22'])
		await chips[2]!.trigger('click')

		expect(wrapper.emitted('chooseScope')).toEqual([[{ own: true, siblings: false, parent: false }]])
	})

	// spec: LOUPE-005.10
	it('asks to switch a folder on when every chip is off', () => {
		const wrapper = mountGroup(ready(), { own: false, siblings: false, parent: false })

		expect(wrapper.text()).toContain('Switch on a folder above to see similar photos.')
		expect(cards(wrapper)).toHaveLength(0)
	})

	// spec: LOUPE-005.11
	it('shows the 24 closest, then 24 more on each Show more, and starts again at 24 on a scope switch', async () => {
		const many = Array.from({ length: 60 }, (_, at) => ({ ...SIMILAR, fileId: 100 + at, name: `IMG_${100 + at}.jpg`, etag: `e${at}` }))
		const wrapper = mountGroup(ready({ ...ANSWER, similar: many }))

		expect(cards(wrapper)).toHaveLength(25)
		expect(wrapper.text()).toContain('Narrow the scope above to see fewer.')
		await buttonNamed(wrapper, 'Show 24 more')!.trigger('click')
		expect(cards(wrapper)).toHaveLength(49)
		await buttonNamed(wrapper, 'Show 12 more')!.trigger('click')
		expect(cards(wrapper)).toHaveLength(61)
		expect(wrapper.findAll('button').some((button) => button.text().startsWith('Show '))).toBe(false)
		await wrapper.setProps({ scope: { own: true, siblings: false, parent: true } })

		expect(cards(wrapper)).toHaveLength(25)
	})

	// spec: LOUPE-005.12
	it('gives each section one Tab stop and moves the focus with the arrow keys, Home and End', async () => {
		const wrapper = mountGroup()
		const all = () => cards(wrapper)

		expect(all().map((card) => card.attributes('tabindex'))).toEqual(['0', '-1', '-1', '-1'])
		expect(rows(wrapper).map((row) => row.attributes('tabindex'))).toEqual(['0', '-1', '-1'])
		await all()[0]!.trigger('keydown', { key: 'ArrowRight' })
		expect(all().map((card) => card.attributes('tabindex'))).toEqual(['-1', '0', '-1', '-1'])
		expect(document.activeElement).toBe(all()[1]!.element)
		await all()[1]!.trigger('keydown', { key: 'End' })
		expect(document.activeElement).toBe(all()[3]!.element)
		await all()[3]!.trigger('keydown', { key: 'ArrowUp' })
		expect(document.activeElement).toBe(all()[2]!.element)
		await all()[2]!.trigger('keydown', { key: 'Home' })
		expect(document.activeElement).toBe(all()[0]!.element)
		await rows(wrapper)[0]!.trigger('keydown', { key: 'ArrowDown' })

		expect(document.activeElement).toBe(rows(wrapper)[1]!.element)
		expect(all()[0]!.attributes('tabindex')).toBe('0')
	})

	// spec: LOUPE-005.13, LOUPE-005.16, LOUPE-005.18
	it('gives each unlocked similar card Pick and Reject toggles and says its flag, none on the shown photo or a locked card', async () => {
		const wrapper = mountGroup(ready(), ALL, { phase: FLAGS_PHASE.READY, flagOf: (fileId) => (fileId === 21 ? 'rejected' : 'unflagged') })
		const [shown, near, sibling, locked] = cards(wrapper)

		expect(shown!.findAll('button')).toHaveLength(0)
		expect(locked!.findAll('button')).toHaveLength(0)
		expect(sibling!.text()).toContain('Rejected')
		expect(sibling!.attributes('aria-label')).toContain('Rejected')
		expect(sibling!.findAll('button').map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([['Pick', 'false'], ['Reject', 'true']])
		expect(near!.findAll('button').map((button) => button.attributes('tabindex'))).toEqual(['-1', '-1'])
		await near!.findAll('button')[1]!.trigger('click')

		expect(wrapper.emitted('setFlag')).toEqual([[expect.objectContaining({ fileId: 20 }), 'rejected']])
	})

	// spec: LOUPE-005.13, LOUPE-005.14, LOUPE-005.15, LOUPE-005.16
	it('flags the focused card by P, X and U, picks it and rejects the rest by Shift+P, and undoes by Ctrl+Z', async () => {
		const wrapper = mountGroup()
		const press = (init: KeyboardEventInit) => document.dispatchEvent(new KeyboardEvent('keydown', { ...init, cancelable: true }))

		press({ key: 'x' })
		press({ key: 'P', shiftKey: true })
		expect(wrapper.emitted('setFlag')).toBeUndefined()
		expect(wrapper.emitted('pickThisRejectRest')).toEqual([[null, [expect.objectContaining({ fileId: 20 }), expect.objectContaining({ fileId: 21 }), expect.objectContaining({ fileId: 22 })]]])
		expect(buttonNamed(wrapper, 'Reject the other 2')).toBeDefined()
		await cards(wrapper)[0]!.trigger('keydown', { key: 'ArrowRight' })
		// A slow press decides, and the tooltip names the key (APP-002.10, APP-002.15).
		expect(buttonNamed(wrapper, 'Pick this, reject the other 1')!.attributes()).toMatchObject({ 'data-tip-key': 'Shift+P', 'data-tip-hover-only': '' })
		expect(buttonNamed(wrapper, 'Back to the photo')!.attributes('data-tip-key')).toBe('S')
		press({ key: 'x' })
		press({ key: 'p' })
		press({ key: 'u' })
		press({ key: 'P', shiftKey: true })
		press({ key: 'z', ctrlKey: true })

		expect(wrapper.emitted('setFlag')).toEqual([[expect.objectContaining({ fileId: 20 }), 'rejected'], [expect.objectContaining({ fileId: 20 }), 'picked'], [expect.objectContaining({ fileId: 20 }), 'unflagged']])
		expect(wrapper.emitted('pickThisRejectRest')![1]).toEqual([expect.objectContaining({ fileId: 20 }), [expect.objectContaining({ fileId: 21 }), expect.objectContaining({ fileId: 22 })]])
		expect(wrapper.emitted('undoFlagStep')).toHaveLength(1)
		await buttonNamed(wrapper, 'Pick this, reject the other 1')!.trigger('click')
		expect(wrapper.emitted('pickThisRejectRest')).toHaveLength(3)
	})

	// spec: LOUPE-005.16
	it('counts no locked or rejected card in the rest, and flags nothing from a locked card', async () => {
		const wrapper = mountGroup(ready(), ALL, { phase: FLAGS_PHASE.READY, flagOf: (fileId) => (fileId === 21 ? 'rejected' : 'unflagged') })
		const press = (init: KeyboardEventInit) => document.dispatchEvent(new KeyboardEvent('keydown', init))

		expect(buttonNamed(wrapper, 'Reject the other 1')).toBeDefined()
		await cards(wrapper)[0]!.trigger('keydown', { key: 'End' })
		press({ key: 'x' })
		press({ key: 'P', shiftKey: true })

		expect(wrapper.emitted('setFlag')).toBeUndefined()
		expect(wrapper.emitted('pickThisRejectRest')).toBeUndefined()
		expect(buttonNamed(wrapper, 'Pick this, reject the other 1')!.attributes('aria-disabled')).toBe('true')
	})

	// spec: LOUPE-005.13, LOUPE-005.14
	it('keeps the flag line and the rest button in place: an unflagged card reserves the line, a rest of none disables the button', async () => {
		const wrapper = mountGroup(ready(), ALL, { phase: FLAGS_PHASE.READY, flagOf: (fileId) => (fileId === 20 ? 'picked' : 'rejected') })
		const [shown, near, sibling, locked] = cards(wrapper)

		expect(near!.find('.lookalike-card__flag').text()).toBe('Picked')
		expect(near!.find('.flag-mark--picked').exists()).toBe(true)
		expect(sibling!.find('.flag-mark--rejected').exists()).toBe(true)
		expect(shown!.find('.lookalike-card__flag').exists()).toBe(false)
		expect(locked!.find('.lookalike-card__flag').exists()).toBe(false)
		await near!.trigger('focusin')
		expect(buttonNamed(wrapper, 'Pick this, reject the other 0')!.attributes('aria-disabled')).toBe('true')
		await shown!.trigger('focusin')
		await wrapper.setProps({ flags: { phase: FLAGS_PHASE.READY, flagOf: () => 'unflagged' } })

		expect(near!.find('.lookalike-card__flag').exists()).toBe(true)
		expect(near!.find('.lookalike-card__flag').text()).toBe('')
		expect(near!.find('.flag-mark').exists()).toBe(false)
		expect(buttonNamed(wrapper, 'Reject the other 2')!.attributes('aria-disabled')).toBeUndefined()
	})

	// spec: LOUPE-005.18
	it('disables the flags while they are read and says when they could not be read', async () => {
		const wrapper = mountGroup(ready(), ALL, { phase: FLAGS_PHASE.READING, flagOf: () => 'unflagged' })
		const press = (init: KeyboardEventInit) => document.dispatchEvent(new KeyboardEvent('keydown', init))

		expect(cards(wrapper)[1]!.findAll('button').every((button) => button.attributes('aria-disabled') !== undefined)).toBe(true)
		expect(buttonNamed(wrapper, 'Reject the other 2')!.attributes('aria-disabled')).toBe('true')
		press({ key: 'P', shiftKey: true })
		expect(wrapper.emitted('pickThisRejectRest')).toBeUndefined()
		await wrapper.setProps({ flags: { phase: FLAGS_PHASE.FAILED, flagOf: () => 'unflagged' } })

		expect(wrapper.text()).toContain('The flags could not be read.')
		expect(cards(wrapper)[1]!.findAll('button').every((button) => button.attributes('aria-disabled') !== undefined)).toBe(true)
	})

	// spec: LOUPE-005.15
	it('leaves Ctrl+Z typed into a field, and a key with Alt, to the browser', () => {
		const wrapper = mountGroup()
		const field = document.createElement('input')
		document.body.append(field)
		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', altKey: true }))
		field.remove()

		expect(wrapper.emitted('undoFlagStep')).toBeUndefined()
		expect(wrapper.emitted('setFlag')).toBeUndefined()
	})
})

describe('the lookalike cards of edited photos', () => {
	withFrames()

	// spec: EDIT-007.2, EDIT-007.3
	it('show the edit of the shown photo and of a similar one, each with its mark', async () => {
		const { context } = fakeEditContext({ stated: new Map([[1, writeOf(exposed(1))]]) })
		const similar = { ...SIMILAR, sidecarIds: [120] }
		const row = { fileId: 120, kind: 'sidecar', etag: 'e', reader: 4, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit: JSON.stringify({ 'crs:Exposure2012': '-1.00' }), tags: null }
		const asked: (readonly number[])[] = []
		const lookup = async (ids: readonly number[]) => {
			asked.push(ids)
			return [row]
		}
		const { wrapper } = mountWithEdit(LoupeLookalikeGroup, { state: ready({ ...ANSWER, copies: null, similar: [similar] }), photo: { ...PHOTO, picture: photo(1) }, scope: ALL, previewOf: () => '/preview', flags: READY_FLAGS }, { context, provide: { [XMP_LOOKUP as symbol]: lookup } })
		await flushPromises()

		expect(asked).toEqual([[120]])
		expect(wrapper.findAll('[data-edit-key]')).toHaveLength(2)
		expect(wrapper.findAll('.edited-mark')).toHaveLength(2)
	})
})
