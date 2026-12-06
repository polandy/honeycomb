// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import FolderTree from '../../../src/components/FolderTree.vue'
import { allMoved } from '../move-fixtures.ts'
import { confirmButton, mountDialogs } from './mount-move-dialogs.ts'

const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }))

describe('MoveDialogs: target', () => {
	// spec: MOVE-004.3
	it('counts the photos in the title, numbers the chips, favourites starred, and chooses one by its key', async () => {
		const { wrapper, moving, pair, single } = mountDialogs()
		moving.open([pair, single])
		await flushPromises()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Move 2 photos')
		expect(wrapper.findAll('.move-dialog__chip').map((chip) => chip.text())).toEqual(['1★ Fav/', '2Old/'])

		press('2')
		await flushPromises()

		expect(moving.target.value).toBe('/Old')
		expect(wrapper.find('.move-dialog__target').text()).toContain('Moving to /Old')
		wrapper.unmount()
	})

	// spec: MOVE-004.3
	it('chooses a chip by its key while a button has the focus, as after tapping a chip', async () => {
		const { wrapper, moving, pair } = mountDialogs()
		moving.open([pair])
		await flushPromises()
		const chip = wrapper.findAll('.move-dialog__chip')[0]!
		await chip.trigger('click')

		chip.element.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }))
		await flushPromises()

		expect(moving.target.value).toBe('/Old')
		wrapper.unmount()
	})

	// spec: MOVE-004.4
	it('browses for one folder with the breadcrumb and where the first photo lands, the open folder set\'s blocked', async () => {
		const { wrapper, moving, pair } = mountDialogs()
		moving.open([pair])
		await flushPromises()

		await wrapper.find('.move-dialog__browse').trigger('click')
		await flushPromises()
		const list = wrapper.findComponent(FolderTree)
		expect(list.props()).toMatchObject({ single: true, blocked: ['/Trip'] })
		expect(confirmButton(wrapper).attributes('disabled')).toBe('')
		expect(wrapper.find('.move-picker__footer').text()).toBe('No folder chosen yet')

		list.vm.$emit('toggle', '/Out/2026')
		await flushPromises()
		expect(list.props('ticked')).toEqual(['/Out/2026'])
		expect(wrapper.find('.move-picker__crumbs').text()).toBe('Out › 2026')
		expect(wrapper.find('.move-picker__lands').text()).toBe('First photo lands in /Out/2026/IMG_1.JPG')
		expect(confirmButton(wrapper).text()).toBe('Choose 2026')
		expect(wrapper.findAll('[role="dialog"] button').map((button) => button.text())).toContain('New folder')
		await wrapper.findComponent(ConfirmDialog).vm.$emit('confirm')
		await flushPromises()

		expect(moving.target.value).toBe('/Out/2026')
		wrapper.unmount()
	})

	// spec: MOVE-004.5
	it('adds the target to the favourites and removes it', async () => {
		const { wrapper, moving, pair, settings } = mountDialogs()
		moving.open([pair])
		moving.choose('/New')
		await flushPromises()

		const toggle = () => wrapper.find('.move-dialog__favourite')
		expect(toggle().text()).toBe('☆ Add to favourites')
		await toggle().trigger('click')
		expect(settings.value.moveFavourites).toEqual(['/Fav', '/New'])
		expect(toggle().text()).toBe('★ Favourite')
		await toggle().trigger('click')
		expect(settings.value.moveFavourites).toEqual(['/Fav'])
		wrapper.unmount()
	})
})

describe('MoveDialogs: New names', () => {
	// spec: MOVE-004.6, MOVE-004.8
	it('groups the photos by target folder, shows old and new names, opens the files and moves on Enter', async () => {
		const { wrapper, moving, pair, single, sent } = mountDialogs()
		moving.open([pair, single])
		await flushPromises()
		expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.findAll('.new-names__header').map((header) => header.text())).toEqual(['/Out2 photos · 3 files'])
		expect(wrapper.findAll('.new-name__old').map((name) => name.text())).toEqual(['IMG_1', 'IMG_2'])
		expect(wrapper.findAll('.new-name__files').map((files) => files.text())).toEqual(['JPG · CR3 · 3 kB', 'JPG · 1 kB'])
		expect(wrapper.findAll('.new-name__new').map((name) => name.text())).toEqual(['IMG_1', 'IMG_2'])
		expect(wrapper.find('.new-name__file').exists()).toBe(false)

		await wrapper.find('.new-name__toggle').trigger('click')
		expect(wrapper.find('.new-name__toggle').attributes('aria-expanded')).toBe('true')
		expect(wrapper.findAll('.new-name__file').map((row) => row.text())).toEqual(['Trip/IMG_1.JPG→ /Out/IMG_1.JPG', 'Trip/IMG_1.CR3→ /Out/IMG_1.CR3'])
		expect(confirmButton(wrapper).text()).toBe('Move 3 files')

		press('Enter')
		await flushPromises()

		expect(sent).toHaveLength(1)
		wrapper.unmount()
	})

	// spec: MOVE-004.7, MOVE-004.8
	it('gives each conflict a warning bar and its own choice, strikes a skipped photo and sets all', async () => {
		const { wrapper, moving, pair, single } = mountDialogs({ held: ['IMG_1.JPG', 'IMG_2.JPG'] })
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.findAll('.new-name__clash').map((bar) => bar.text())).toEqual([
			'a file with this name is already in Out',
			'a file with this name is already in Out',
		])
		const groups = () => wrapper.findAll('[role="radiogroup"]').filter((group) => group.classes('conflict-choice'))
		expect(groups()).toHaveLength(3)
		expect(groups()[1]!.findAll('[role="radio"]').map((radio) => [radio.text(), radio.attributes('aria-checked')])).toEqual([['Add suffix', 'true'], ['Skip', 'false'], ['Replace', 'false']])

		await groups()[1]!.findAll('[role="radio"]')[1]!.trigger('click')
		expect(wrapper.findAll('.new-name').map((row) => row.classes('new-name--skipped'))).toEqual([true, false])
		expect(wrapper.findAll('.new-name')[0]!.find('.new-name__tag').text()).toBe('skipped')
		expect(confirmButton(wrapper).text()).toBe('Move 1 file')

		await groups()[0]!.findAll('[role="radio"]')[2]!.trigger('click')
		expect(wrapper.findAll('.new-name__tag').map((tag) => tag.text())).toEqual(['replaces the existing file', 'replaces the existing file'])
		expect(wrapper.find('.new-names__note').text()).toContain('replaced files stay in the Nextcloud trash bin')

		await groups()[0]!.findAll('[role="radio"]')[1]!.trigger('click')
		expect(confirmButton(wrapper).attributes('disabled')).toBe('')
		wrapper.unmount()
	})

	// spec: MOVE-004.7
	it('shows the suffix a conflict adds in the new name and as a note', async () => {
		const { wrapper, moving, single } = mountDialogs({ held: ['IMG_2.JPG'] })
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.find('.new-names__all').exists()).toBe(false)
		expect(wrapper.find('.new-name__new').text()).toBe('IMG_2-2')
		expect(wrapper.find('.new-name__suffix').text()).toBe('-2')
		expect(wrapper.find('.new-name__tag').text()).toBe('-2 added')
		wrapper.unmount()
	})

	// spec: MOVE-001.10
	it('notes a photo numbered by its place in the move', async () => {
		const { wrapper, moving, pair, sunset } = mountDialogs({ template: '{number}.{ext}' })
		moving.open([pair, sunset])
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.findAll('.new-name__new').map((name) => name.text())).toEqual(['1', '2'])
		expect(wrapper.findAll('.new-name')[1]!.find('.new-name__tag').text()).toBe('numbered by its place in the move: its file name does not end in digits')
		expect(confirmButton(wrapper).text()).toBe('Move 3 files')
		wrapper.unmount()
	})
})

describe('MoveDialogs: progress', () => {
	// spec: MOVE-004.17
	it('shows how many photos were sent while the move runs', async () => {
		let release = () => {}
		const { wrapper, moving, pair } = mountDialogs({}, (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()

		const done = moving.confirm()
		await flushPromises()
		expect(wrapper.findComponent(ConfirmDialog).props('progress')).toEqual({ done: 0, total: 1 })
		release()
		await done
		wrapper.unmount()
	})
})

describe('MoveDialogs: storages', () => {
	// spec: MOVE-004.16
	it('lists a picture that would leave its shared folder or storage in the red Not moved group', async () => {
		const { wrapper, moving, pair, single } = mountDialogs({ storages: { '/Trip': '/Trip' } })
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		expect(wrapper.findAll('.new-names__group').map((group) => group.classes('new-names__group--not-moved'))).toEqual([true])
		expect(wrapper.find('.new-names__header').text()).toBe('Not moved2 photos · 3 files')
		expect(wrapper.findAll('.new-name__reason').map((row) => row.text())).toEqual([
			'IMG_1 is not moved: the target is outside its shared folder or storage',
			'IMG_2 is not moved: the target is outside its shared folder or storage',
		])
		expect(confirmButton(wrapper).attributes('disabled')).toBe('')
		wrapper.unmount()
	})
})

describe('MoveDialogs: report', () => {
	// spec: MOVE-004.12
	it('lists each failed file with its reason and closes', async () => {
		const { wrapper, moving, single } = mountDialogs({}, async (request) => request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'locked', replaced: false }))))
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()
		await flushPromises()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Move finished with errors')
		expect(wrapper.find('.trash-files').text()).toContain('File is locked (another process is writing to it)')

		await wrapper.findComponent(ConfirmDialog).vm.$emit('confirm')
		expect(moving.report.value).toBeNull()
		wrapper.unmount()
	})

	// spec: MOVE-004.21, MOVE-004.22, MOVE-004.23
	it('lists the files the replace would delete for good, Cancel focused, and replaces or keeps them', async () => {
		const answer: Parameters<typeof mountDialogs>[1] = async (request) => request.map((files) => files.map(({ fileId, path, replace }) => (replace?.permanent === true ? { fileId, result: 'moved', replaced: true, path, newFileId: fileId, etag: 'm' } : { fileId, result: 'tooLarge', replaced: false })))
		const { wrapper, moving, single, sent } = mountDialogs({ held: ['IMG_2.JPG'] }, answer)
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()
		moving.setChoice(single, 'replace')
		await moving.confirm()
		await flushPromises()

		const dialog = wrapper.findComponent(ConfirmDialog)
		expect(dialog.props()).toMatchObject({ title: '1 file will be replaced permanently', confirmLabel: 'Replace permanently', danger: true, cancel: true, focusCancel: true })
		expect(wrapper.text()).toContain('Replaced, they cannot be restored, and Undo does not bring them back.')
		expect(wrapper.find('.move-dialog__unkept').text()).toContain('/Out/IMG_2.JPG')
		expect(wrapper.find('.move-dialog__unkept').text()).toContain('Larger than the trash bin allows')

		await dialog.vm.$emit('confirm')
		await flushPromises()
		expect(sent).toHaveLength(2)
		expect(moving.warning.value).toBeNull()
		wrapper.unmount()
	})

	// spec: MOVE-004.23
	it('keeps the photo when the permanent replace warning is cancelled', async () => {
		const { wrapper, moving, single, sent } = mountDialogs({ held: ['IMG_2.JPG'] }, async (request) => request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'noTrashBin', replaced: false }))))
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()
		moving.setChoice(single, 'replace')
		await moving.confirm()
		await flushPromises()

		await wrapper.findComponent(ConfirmDialog).vm.$emit('cancel')
		await flushPromises()

		expect(sent).toHaveLength(1)
		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Move finished with errors')
		expect(wrapper.find('.trash-files').text()).toContain('Not moved: the file it would replace has no trash bin on its storage')
		wrapper.unmount()
	})

	// spec: MOVE-004.33
	it('offers no permanent replace while the administrator turned permanent deletion off, and says why', async () => {
		const { wrapper, moving, single, sent } = mountDialogs({ held: ['IMG_2.JPG'] }, async (request) => request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'tooLarge', replaced: false }))), { permanentDelete: false })
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()
		moving.setChoice(single, 'replace')
		await moving.confirm()
		await flushPromises()

		expect(wrapper.findAll('[role="dialog"] button').map((button) => button.text())).toEqual(['Close'])
		expect(wrapper.text()).not.toContain('Replace permanently')
		expect(wrapper.text()).toContain('Permanent deletion is turned off by the administrator.')
		expect(wrapper.find('.move-dialog__unkept').text()).toContain('/Out/IMG_2.JPG')

		await wrapper.findComponent(ConfirmDialog).vm.$emit('cancel')
		await flushPromises()
		expect(sent).toHaveLength(1)
		wrapper.unmount()
	})
})
