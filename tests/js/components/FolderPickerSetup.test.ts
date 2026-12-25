// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Folder } from '../../../src/api/index.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderPicker from '../../../src/components/FolderPicker.vue'
import { formatNumber } from '../../../src/shared/l10n.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const folder = (name: string, pictures: number, hasSubfolders = false): Folder => ({ name, path: `/${name}`, hasSubfolders, pictures, picturesBelow: pictures, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })
const FOLDERS = [folder('Archive', 0, true), folder('Trip', 2), folder('Docs', 1), folder('Empty', 0)]

/** `count` pictures of /Trip, none without subfolders in /Archive or /Empty, and `count` below it with them. */
const photos = (count: number): ListingEntry[] => Array.from({ length: count }, (_, index) => listingEntry(index + 1, `/Trip/IMG_${index}.JPG`))

async function mountPicker(props: { roots?: string[], includeSubfolders?: boolean, below?: number, own?: number } = {}) {
	const calls: string[] = []
	const listEntries = (path: string, subfolders: boolean) => {
		calls.push(`${path}${subfolders ? ' +' : ''}`)
		const count = path === '/Archive' || path === '/Empty' ? (subfolders ? props.below ?? 0 : 0) : props.own ?? 2
		return Promise.resolve({ entries: photos(count), truncated: false })
	}
	const wrapper = mount(FolderPicker, {
		props: { current: null, listFolders: () => Promise.resolve(FOLDERS), listEntries, roots: props.roots ?? [], ...(props.includeSubfolders === undefined ? {} : { includeSubfolders: props.includeSubfolders }) },
		global: { stubs: { NcDialog: DialogStub } },
	})
	await flushPromises()
	const row = (name: string) => wrapper.findAll('[role="treeitem"]').find((each) => each.find('.folder-tree__name').text() === name)!
	const tick = async (name: string) => {
		await row(name).trigger('click')
		await flushPromises()
	}
	const switchBox = () => wrapper.find('input[type="checkbox"]').element as HTMLInputElement
	const confirm = () => wrapper.findAll('button').at(-1)!
	const turnOn = () => wrapper.findAll('button').find((button) => button.text() === 'Turn on Include subfolders')
	return { wrapper, calls, row, tick, switchBox, confirm, turnOn }
}

describe('FolderPicker confirm button', () => {
	// spec: LISTING-003.26
	it.each([[1, 'Cull 1 photo'], [2, 'Cull 2 photos'], [2297, `Cull ${formatNumber(2297)} photos`]])('names the %s photos it culls', async (count, label) => {
		const picker = await mountPicker({ own: count })

		await picker.tick('Trip')

		expect(picker.confirm().text()).toBe(label)
		expect(picker.confirm().attributes('aria-disabled')).toBeUndefined()
	})

	// spec: LISTING-003.26
	it('offers one tap to turn on Include subfolders when the ticked folder holds no photos', async () => {
		const picker = await mountPicker({ below: 7, includeSubfolders: false })
		await picker.tick('Empty')

		expect(picker.wrapper.text()).toContain('No photos in the ticked folders.')
		expect(picker.confirm().attributes('aria-disabled')).toBe('true')
		await picker.turnOn()!.trigger('click')
		await flushPromises()

		expect(picker.switchBox().checked).toBe(true)
		expect(picker.wrapper.emitted('update:includeSubfolders')).toEqual([[true]])
		expect(picker.confirm().text()).toBe('Cull 7 photos')
		expect(picker.turnOn()).toBeUndefined()
	})

	// spec: LISTING-003.26
	it('offers no turn-on while the switch is on, nothing is ticked, or photos were found', async () => {
		const empty = await mountPicker({ includeSubfolders: true, below: 0 })
		await empty.tick('Empty')
		expect(empty.wrapper.text()).toContain('No photos in the ticked folders.')
		expect(empty.turnOn()).toBeUndefined()

		const nothing = await mountPicker()
		expect(nothing.turnOn()).toBeUndefined()

		const found = await mountPicker()
		await found.tick('Trip')
		expect(found.turnOn()).toBeUndefined()
	})

	// spec: LISTING-003.26
	it('keeps the summary and the buttons in the footer, which stays in view', async () => {
		const picker = await mountPicker()
		await picker.tick('Trip')

		expect(picker.wrapper.find('.folder-picker__status').text()).toContain('2 photos in 1 folder')
	})
})

describe('FolderPicker Include subfolders', () => {
	// spec: LISTING-003.28
	it('starts with the choice the library page remembers', async () => {
		expect((await mountPicker({ includeSubfolders: true })).switchBox().checked).toBe(true)
		expect((await mountPicker({ includeSubfolders: false })).switchBox().checked).toBe(false)
	})

	// spec: LISTING-003.28
	it('reports the user turning the switch, so the choice is remembered', async () => {
		const picker = await mountPicker({ includeSubfolders: false })

		await picker.wrapper.find('input[type="checkbox"]').setValue(true)

		expect(picker.wrapper.emitted('update:includeSubfolders')).toEqual([[true]])
	})

	// spec: LISTING-003.28
	it('turns it on for a first folder with subfolders and no photos of its own, without remembering that', async () => {
		const picker = await mountPicker({ includeSubfolders: false, below: 7 })

		await picker.tick('Archive')

		expect(picker.switchBox().checked).toBe(true)
		expect(picker.calls).toContain('/Archive +')
		expect(picker.wrapper.emitted('update:includeSubfolders')).toBeUndefined()
	})

	// spec: LISTING-003.28
	it('leaves it off for a folder with photos of its own, and for a second tick', async () => {
		const picker = await mountPicker({ includeSubfolders: false })

		await picker.tick('Trip')
		await picker.tick('Archive')

		expect(picker.switchBox().checked).toBe(false)
	})
})

describe('FolderPicker library roots first', () => {
	// spec: LISTING-003.27
	it('lists the folders in the roots, then the others as one collapsed group', async () => {
		const picker = await mountPicker({ roots: ['/Trip'] })

		expect(picker.wrapper.findAll('.folder-tree__item:not(.folder-tree__group)').map((each) => each.find('.folder-tree__name').text())).toEqual(['Trip'])
		const group = picker.wrapper.find('.folder-tree__group')
		expect(group.text()).toContain('Outside your library roots')
		expect(group.text()).toContain('3')
		expect(group.attributes('aria-expanded')).toBe('false')
	})

	// spec: LISTING-003.27
	it('opens the group to the disabled folders and folds it again', async () => {
		const picker = await mountPicker({ roots: ['/Trip'] })

		await picker.wrapper.find('.folder-tree__group').trigger('click')

		expect(picker.wrapper.findAll('.folder-tree__item:not(.folder-tree__group)').map((each) => each.find('.folder-tree__name').text())).toEqual(['Trip', 'Archive', 'Docs', 'Empty'])
		expect(picker.row('Docs').attributes('aria-disabled')).toBe('true')
		await picker.wrapper.find('.folder-tree__group').trigger('click')
		expect(picker.wrapper.findAll('.folder-tree__item:not(.folder-tree__group)')).toHaveLength(1)
	})

	// spec: LISTING-003.27
	it('shows no group while no root is set', async () => {
		const picker = await mountPicker()

		expect(picker.wrapper.find('.folder-tree__group').exists()).toBe(false)
		expect(picker.wrapper.findAll('[role="treeitem"]')).toHaveLength(4)
	})
})
