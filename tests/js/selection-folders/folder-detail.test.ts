// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderPreview } from '../../../src/selection-folders/preview-model.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import FolderDetail from '../../../src/selection-folders/components/FolderDetail.vue'
import PairCard from '../../../src/selection-folders/components/PairCard.vue'
import { classify } from '../../../src/selection-folders/copy-class.ts'
import { previewOf, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { ActionsStub } from '../components/stubs.ts'
import { copyFacts, latest } from './selection-folders-fixtures.ts'

const firstFolder = (scan = latest()): FolderPreview => previewOf(scan).folders[0]!

function mountDetail(preview = firstFolder()) {
	return mount(FolderDetail, { props: { preview }, attachTo: document.body })
}

const chips = (wrapper: ReturnType<typeof mountDetail>) => wrapper.findAll('[data-chip]').map((chip) => chip.text())
const pairs = (wrapper: ReturnType<typeof mountDetail>) => wrapper.findAll('[data-copy]').map((pair) => [pair.attributes('data-copy'), pair.attributes('data-class')])

describe('FolderDetail', () => {
	// spec: SELFOLDERS-003.4, SELFOLDERS-001.10
	it('shows the trip, where the folder lies, the tag, the trip folder and filters the pairs by one chip', async () => {
		const wrapper = mountDetail()

		expect(wrapper.find('.folder-detail__title').text()).toBe('trip-a-2010')
		expect([wrapper.find('.folder-detail__place .folder-place__parent').text(), wrapper.find('.folder-detail__place .folder-place__name').text(), wrapper.find('.folder-detail__place').attributes('data-tip')]).toEqual(['Photos', 'selektion-trip-a-2010', 'Photos/selektion-trip-a-2010'])
		expect(wrapper.find('[data-tag]').text()).toBe('Tag: Selektion/trip-a-2010')
		expect(wrapper.find('.folder-detail__trip-folder').text()).toBe('Trip folder: 01-city-a … 03-city-c')
		expect(chips(wrapper)).toEqual(['All 4', 'Identical 1', 'Re-encoded 1', 'Edited 1', 'DNG only 1'])
		expect(pairs(wrapper)).toHaveLength(4)

		await wrapper.find('[data-chip="edited"]').trigger('click')
		expect(pairs(wrapper)).toEqual([['3', 'edited']])
		await wrapper.find('[data-chip="all"]').trigger('click')
		expect(pairs(wrapper)).toHaveLength(4)
	})

	// spec: SELFOLDERS-003.4
	it('says when a chip has no pair left, Show all brings them back, and a folder without copies says so', async () => {
		const wrapper = mountDetail()
		await wrapper.find('[data-chip="re-encoded"]').trigger('click')
		await wrapper.setProps({ preview: firstFolder(withPairFlags(latest(), 2, { notACopy: true })) })

		expect(wrapper.text()).toContain('No re-encoded photos in this folder')
		await wrapper.findAll('button').find((button) => button.text() === 'Show all')!.trigger('click')
		expect(pairs(wrapper)).toHaveLength(4)

		const empty = mountDetail({ ...firstFolder(), verdicts: [] })
		expect(empty.text()).toContain('No photos in this folder')
		expect(empty.find('[data-chip]').exists()).toBe(false)
	})

	// spec: SELFOLDERS-003.10
	it('edits the trip tag and refuses a slash, a bar or nothing with the reason', async () => {
		const wrapper = mountDetail()
		await wrapper.findAll('button').find((button) => button.text() === 'Edit tag')!.trigger('click')
		const field = wrapper.findComponent(NcTextField)
		const save = () => wrapper.findAll('button').find((button) => button.text() === 'Save')!

		for (const [text, reason] of [['a/b', 'A tag name cannot contain "/".'], ['a|b', 'A tag name cannot contain "|".'], ['  ', 'Enter a name.']] as const) {
			field.vm.$emit('update:modelValue', text)
			await flushPromises()
			expect(field.props('helperText')).toBe(reason)
			expect(save().attributes('aria-disabled')).toBe('true')
		}
		await wrapper.find('form').trigger('submit')
		expect(wrapper.emitted('trip')).toBeUndefined()

		field.vm.$emit('update:modelValue', ' Asia 2009 ')
		await flushPromises()
		await wrapper.find('form').trigger('submit')
		expect(wrapper.emitted('trip')).toEqual([['Asia 2009']])
		expect(wrapper.find('form').exists()).toBe(false)
	})

	// spec: SELFOLDERS-003.13
	it('shows the folder\'s kind pressed, emits the other kind, and locks the switch once the tags are written', async () => {
		const wrapper = mountDetail()
		const kinds = () => wrapper.findAll('[data-kind]').map((kind) => [kind.attributes('data-kind'), kind.text(), kind.attributes('aria-pressed')])

		expect(wrapper.find('.folder-detail__kind').attributes('aria-label')).toBe('Kind')
		expect(kinds()).toEqual([['selection', 'Selection', 'true'], ['slideshow', 'Slideshow', 'false']])
		await wrapper.find('[data-kind="selection"]').trigger('click')
		expect(wrapper.emitted('kind')).toBeUndefined()
		await wrapper.find('[data-kind="slideshow"]').trigger('click')
		expect(wrapper.emitted('kind')).toEqual([['slideshow']])

		await wrapper.setProps({ tagFixed: true })
		expect(wrapper.findAll('[data-kind]').map((kind) => kind.attributes('aria-disabled'))).toEqual(['true', 'true'])
	})

	// spec: SELFOLDERS-003.10
	it('cancels an edit, and another folder starts on All without an edit', async () => {
		const wrapper = mountDetail()
		await wrapper.findAll('button').find((button) => button.text() === 'Edit tag')!.trigger('click')
		await wrapper.findAll('button').find((button) => button.text() === 'Cancel')!.trigger('click')
		expect(wrapper.find('form').exists()).toBe(false)

		await wrapper.find('[data-chip="edited"]').trigger('click')
		await wrapper.setProps({ preview: previewOf(latest()).folders[1]! })
		expect(chips(wrapper)).toEqual(['All 1', 'No original 1'])
		expect(wrapper.find('.folder-detail__trip-folder').exists()).toBe(false)
	})

	// spec: SELFOLDERS-003.5
	it('shows both thumbnails, the class, both names and the note of a pair, and none without an original', () => {
		const wrapper = mountDetail()
		const first = wrapper.findAllComponents(PairCard)[0]!

		expect(first.findAll('img')).toHaveLength(2)
		expect(first.find('.pair-card__chip').text()).toBe('Identical')
		expect(first.find('.pair-card__names').text()).toBe('016-IMG_3107 ↔ 01-city-a/IMG_3107')
		expect(first.find('.pair-card__note').text()).toBe('DocumentID')

		const none = mount(PairCard, { props: { verdict: classify(copyFacts({ rule: null, originals: [] })) } })
		expect(none.findAll('img')).toHaveLength(1)
		expect(none.find('.pair-card__none').text()).toBe('none')
		expect(none.find('.pair-card__names').text()).toBe('016-IMG_3107')
	})

	// spec: SELFOLDERS-003.6
	it('opens a pair by one button over its thumbnails, named for what it opens, and no link to Files', async () => {
		const wrapper = mountDetail()
		const card = wrapper.findAllComponents(PairCard)[0]!
		const open = card.find('button.pair-card__open')

		expect(wrapper.find('a').exists()).toBe(false)
		expect(open.attributes('aria-label')).toBe('Compare 016-IMG_3107.jpg with IMG_3107.jpg')
		expect(open.findAll('img')).toHaveLength(2)
		await open.trigger('click')
		expect(wrapper.emitted('openPair')).toEqual([[firstFolder().verdicts[0], open.element]])
		expect(open.attributes('aria-busy')).toBeUndefined()
		await wrapper.setProps({ opening: firstFolder().verdicts[0]!.facts.fileId })
		expect(wrapper.find('button.pair-card__open').attributes('aria-busy')).toBe('true')

		const none = mount(PairCard, { props: { verdict: classify(copyFacts({ rule: null, originals: [] })) } })
		expect(none.find('button.pair-card__open').attributes('aria-label')).toBe('Open 016-IMG_3107.jpg')
	})

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.8
	it('offers Exclude and Not a copy under More, and Include and Undo once set', async () => {
		const actions = async (facts: Parameters<typeof copyFacts>[0]) => {
			const card = mount(PairCard, { props: { verdict: classify(copyFacts(facts)) }, global: { stubs: { NcActions: ActionsStub } } })
			expect(card.find('[data-actions]').attributes('data-actions')).toBe('More')
			return card
		}
		const labels = (card: Awaited<ReturnType<typeof actions>>) => card.findAllComponents(NcActionButton).map((item) => item.text())

		const plain = await actions({})
		expect(labels(plain)).toEqual(['Exclude', 'Not a copy'])
		await plain.findAllComponents(NcActionButton)[0]!.find('button').trigger('click')
		await plain.findAllComponents(NcActionButton)[1]!.find('button').trigger('click')
		expect(plain.emitted('flags')).toEqual([[{ excluded: true }], [{ notACopy: true }]])

		const set = await actions({ excluded: true, notACopy: true })
		expect(labels(set)).toEqual(['Include', 'Undo not a copy'])
		expect(set.find('[data-copy]').classes()).toContain('pair-card--excluded')
		expect(set.find('.pair-card__note').text()).toBe('marked not a copy · Excluded')
		expect(set.find('.pair-card__none').exists()).toBe(true)
		await set.findAllComponents(NcActionButton)[0]!.find('button').trigger('click')
		await set.findAllComponents(NcActionButton)[1]!.find('button').trigger('click')
		expect(set.emitted('flags')).toEqual([[{ excluded: false }], [{ notACopy: false }]])

		expect(labels(await actions({ rule: null, originals: [] }))).toEqual(['Exclude'])
	})
})
