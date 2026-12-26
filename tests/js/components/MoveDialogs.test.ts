// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import FolderTree from '../../../src/components/FolderTree.vue'
import { allMoved } from '../move-fixtures.ts'
import { confirmButton, mountDialogs, pressIn } from './mount-move-dialogs.ts'

describe('MoveDialogs: Destination', () => {
	// spec: MOVE-004.3
	it('counts the photos in the title, numbers the chips, favourites starred, and chooses one by its key in the dialog only', async () => {
		const { wrapper, moving, pair, single } = mountDialogs({ recent: ['/Old', '/Fav'] })
		moving.open([pair, single])
		await flushPromises()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Move 2 photos')
		expect(wrapper.findAll('.move-dialog__chip').map((chip) => chip.text())).toEqual(['1★ Fav/', '2Old/'])
		moving.choose('/Out')
		document.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))
		await flushPromises()
		expect(moving.target.value).toBe('/Out')

		pressIn(wrapper, '1')
		await flushPromises()

		expect(moving.target.value).toBe('/Fav')
		expect(wrapper.findAll('.move-dialog__chip').map((chip) => chip.attributes('aria-pressed'))).toEqual(['true', 'false'])
		wrapper.unmount()
	})

	// spec: MOVE-004.4
	it('chooses a folder in the inline tree, the open folder set\'s blocked, and starts the breadcrumb with it', async () => {
		const { wrapper, moving, pair } = mountDialogs({ recent: [] })
		moving.open([pair])
		await flushPromises()

		const tree = wrapper.findComponent(FolderTree)
		expect(tree.props()).toMatchObject({ single: true, blocked: ['/Trip'], ticked: [] })
		expect(wrapper.findAll('[role="dialog"]')).toHaveLength(1)

		tree.vm.$emit('toggle', '/Out/2026')
		await flushPromises()

		expect(moving.target.value).toBe('/Out/2026')
		expect(tree.props('ticked')).toEqual(['/Out/2026'])
		expect(wrapper.findAll('.move-landing__segment').map((segment) => segment.text())).toEqual(['Outchosen', '2026chosen'])
		wrapper.unmount()
	})

	// spec: MOVE-004.35
	it('tags the subfolders of the first photo and ends with its new name and the counts', async () => {
		const { wrapper, moving, pair, single, settings } = mountDialogs({ template: '{job}/{date:%Y}/{job}_{name}.{ext}', recent: ['/Out'], held: ['A', 'A/x.txt'] })
		settings.value = { ...settings.value, moveJobCodes: ['A'] }
		moving.open([pair, single])
		await flushPromises()

		expect(wrapper.find('.move-landing').attributes('aria-label')).toBe('The photos will land in')
		expect(wrapper.findAll('.move-landing__segment').map((segment) => [segment.find('.move-landing__name').text(), segment.find('.move-landing__tag').text()])).toEqual([['Out', 'chosen'], ['A', 'exists'], ['1970', 'new']])
		expect(wrapper.find('.move-landing__file').text()).toBe('A_IMG_1.JPG')
		expect(wrapper.find('.move-landing__file .move-landing__job').text()).toBe('A')
		expect(wrapper.find('.move-landing__count').text()).toBe('2 photos · 3 files')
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

/** The dialog open on the pictures with `/Out` chosen, on New names. */
async function onNewNames(mounted: ReturnType<typeof mountDialogs>, chosen: Parameters<ReturnType<typeof mountDialogs>['moving']['open']>[0]) {
	mounted.moving.open(chosen)
	mounted.moving.choose('/Out')
	mounted.moving.go(2)
	await flushPromises()
	return mounted
}

describe('MoveDialogs: New names', () => {
	// spec: MOVE-004.6
	it('groups the photos by target folder under Before, After and Status and opens the files', async () => {
		const mounted = mountDialogs()
		const opened = await onNewNames(mounted, [mounted.pair, mounted.single])
		const names = opened.wrapper

		expect(names.find('.move-names__into').text()).toBe('Into /Out')
		expect(names.findAll('.new-names__columns span').map((column) => column.text())).toEqual(['Before', 'After', 'Status'])
		expect(names.findAll('.new-names__header').map((header) => header.text())).toEqual(['/Out2 photos · 3 files'])
		expect(names.findAll('.new-name__old').map((name) => name.text())).toEqual(['IMG_1', 'IMG_2'])
		expect(names.findAll('.new-name__files').map((files) => files.text())).toEqual(['JPG · CR3 · 3 kB', 'JPG · 1 kB'])
		expect(names.findAll('.new-name__new').map((name) => name.text())).toEqual(['IMG_1', 'IMG_2'])
		expect(names.findAll('.new-name__tag').map((tag) => tag.text())).toEqual(['Ready', 'Ready'])

		await names.find('.new-name__toggle').trigger('click')
		expect(names.find('.new-name__toggle').attributes('aria-expanded')).toBe('true')
		expect(names.findAll('.new-name__file').map((row) => row.text())).toEqual(['Trip/IMG_1.JPG→ /Out/IMG_1.JPG', 'Trip/IMG_1.CR3→ /Out/IMG_1.CR3'])
		expect(confirmButton(names).text()).toBe('Next: confirm')
		names.unmount()
	})

	// spec: MOVE-004.7
	it('gives each conflict a warning bar and its own choice, strikes a skipped photo and sets all', async () => {
		const mounted = mountDialogs({ held: ['IMG_1.JPG', 'IMG_2.JPG'] })
		const { wrapper, moving } = await onNewNames(mounted, [mounted.pair, mounted.single])

		expect(wrapper.findAll('.new-name__clash').map((bar) => bar.text())).toEqual([
			'a file with this name is already in Out',
			'a file with this name is already in Out',
		])
		const groups = () => wrapper.findAll('[role="radiogroup"]').filter((group) => group.classes('conflict-choice'))
		expect(groups()).toHaveLength(3)
		expect(groups()[1]!.findAll('[role="radio"]').map((radio) => [radio.text(), radio.attributes('aria-checked')])).toEqual([['Add suffix', 'true'], ['Skip', 'false'], ['Replace', 'false']])

		await groups()[1]!.findAll('[role="radio"]')[1]!.trigger('click')
		expect(wrapper.findAll('.new-name').map((row) => row.classes('new-name--skipped'))).toEqual([true, false])
		expect(wrapper.findAll('.new-name')[0]!.find('.new-name__tag').text()).toBe('Skipped')
		expect(moving.counts.value.files).toBe(1)

		await groups()[0]!.findAll('[role="radio"]')[2]!.trigger('click')
		expect(wrapper.findAll('.new-name__tag').map((tag) => tag.text())).toEqual(['Replaces existing file', 'Replaces existing file'])
		expect(wrapper.find('.new-names__note').text()).toContain('replaced files stay in the Nextcloud trash bin')
		wrapper.unmount()
	})

	// spec: MOVE-004.7
	it('shows the suffix a conflict adds in the new name and as its status', async () => {
		const mounted = mountDialogs({ held: ['IMG_2.JPG'] })
		const { wrapper } = await onNewNames(mounted, [mounted.single])

		expect(wrapper.find('.new-names__all').exists()).toBe(false)
		expect(wrapper.find('.new-name__new').text()).toBe('IMG_2-2')
		expect(wrapper.find('.new-name__suffix').text()).toBe('-2')
		expect(wrapper.find('.new-name__tag').text()).toBe('Suffix -2 added')
		wrapper.unmount()
	})

	// spec: MOVE-001.10
	it('notes a photo numbered by its place in the move', async () => {
		const mounted = mountDialogs({ template: '{number}.{ext}' })
		const { wrapper } = await onNewNames(mounted, [mounted.pair, mounted.sunset])

		expect(wrapper.findAll('.new-name__new').map((name) => name.text())).toEqual(['1', '2'])
		expect(wrapper.findAll('.new-name')[1]!.find('.new-name__tag').text()).toBe('numbered by its place in the move: its file name does not end in digits')
		wrapper.unmount()
	})

	// spec: MOVE-004.16
	it('lists a picture that would leave its shared folder or storage in the red Not moved group', async () => {
		const mounted = mountDialogs({ storages: { '/Trip': '/Trip' } })
		const { wrapper } = await onNewNames(mounted, [mounted.pair, mounted.single])

		expect(wrapper.findAll('.new-names__group').map((group) => group.classes('new-names__group--not-moved'))).toEqual([true])
		expect(wrapper.find('.new-names__header').text()).toBe('Not moved2 photos · 3 files')
		expect(wrapper.findAll('.new-name__reason').map((row) => row.text())).toEqual([
			'IMG_1 is not moved: the target is outside its shared folder or storage',
			'IMG_2 is not moved: the target is outside its shared folder or storage',
		])
		wrapper.unmount()
	})
})

describe('MoveDialogs: Confirm', () => {
	// spec: MOVE-004.8, MOVE-004.36
	it('sums the move up, moves on Enter in the dialog and says what Undo and the trash bin do', async () => {
		const mounted = mountDialogs({ held: ['IMG_2.JPG'] })
		const { wrapper, moving, single, sent } = await onNewNames(mounted, [mounted.pair, mounted.single])
		moving.setChoice(single, 'replace')
		moving.go(3)
		await flushPromises()

		expect(wrapper.findAll('.move-confirm__row').map((row) => [row.find('dt').text(), row.find('dd').text()])).toEqual([
			['Into', '/OutChange'],
			['First file', '/Out/IMG_1.JPGChange'],
			['Moving', '2 photos · 3 files'],
			['Conflicts', '1 replaces the existing fileReview'],
		])
		expect(wrapper.find('.move-confirm__note').text()).toBe('Shares, tags, comments and decisions stay with the files on the same storage. Undo in the toast moves them back. Replaced files stay in the Nextcloud trash bin.')
		expect(wrapper.find('.move-confirm__remember').text()).toBe('Remember these patterns for the next move')
		expect(confirmButton(wrapper).text()).toBe('Move 3 files')

		pressIn(wrapper, 'Enter')
		await flushPromises()

		expect(sent).toHaveLength(1)
		wrapper.unmount()
	})

	// spec: MOVE-004.36
	it('lists the photos not moved and shows them in New names', async () => {
		const mounted = mountDialogs({ storages: { '/Trip': '/Trip' } })
		const { wrapper, moving } = await onNewNames(mounted, [mounted.pair])
		moving.go(3)
		await flushPromises()

		expect(wrapper.findAll('.move-confirm__row dt').map((term) => term.text())).toEqual(['Into', 'Moving', 'Not moved'])
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
		await wrapper.findAll('.move-confirm__row button').find((button) => button.text() === 'Show')!.trigger('click')

		expect(moving.step.value).toBe(2)
		expect(wrapper.find('.new-names__filter[aria-pressed="true"]').text()).toBe('Not moved1')
		wrapper.unmount()
	})

	// spec: MOVE-004.8
	it('disables Move with every photo skipped', async () => {
		const mounted = mountDialogs({ held: ['IMG_2.JPG'] })
		const { wrapper, moving, single } = await onNewNames(mounted, [mounted.single])
		moving.setChoice(single, 'skip')
		moving.go(3)
		await flushPromises()

		expect(confirmButton(wrapper).text()).toBe('Move 0 files')
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
		wrapper.unmount()
	})
})

describe('MoveDialogs: sending', () => {
	// spec: MOVE-004.17, MOVE-004.37
	it('shows 0 of N in the footer with the bar and Stop, cannot be cancelled and says the window asks first', async () => {
		let release = () => {}
		const { wrapper, moving, pair } = mountDialogs({ recent: ['/Out'] }, (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		moving.open([pair])
		await flushPromises()

		const done = moving.confirm()
		await flushPromises()
		expect(wrapper.find('.move-steps').exists()).toBe(false)
		expect(wrapper.findComponent(ConfirmDialog).props()).toMatchObject({ cancel: false, confirmLabel: 'Moving…' })
		expect(wrapper.find('.run-progress__line').text()).toBe('Moving 0 of 1 photo to Out…')
		expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
		expect(wrapper.find('.move-sending').text()).toBe('Closing or reloading the window asks first while the move runs.')
		expect(confirmButton(wrapper).attributes('aria-disabled')).toBe('true')
		release()
		await done
		wrapper.unmount()
	})

	// spec: MOVE-004.38
	it('Stop says it finishes the current batch', async () => {
		let release = () => {}
		const { wrapper, moving, pair } = mountDialogs({ recent: ['/Out'] }, (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		moving.open([pair])
		await flushPromises()
		const done = moving.confirm()
		await flushPromises()

		await wrapper.findAll('.run-progress__bar-row button')[0]!.trigger('click')

		expect(moving.state.value).toBe('stopping')
		expect(wrapper.find('.run-progress__line').text()).toBe('Stopping… finishing the current batch')
		release()
		await done
		wrapper.unmount()
	})

	// spec: MOVE-004.39
	it('Run in background closes the dialog and lists the run as a job', async () => {
		let release = () => {}
		const { wrapper, moving, pair } = mountDialogs({ recent: ['/Out'] }, (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		moving.open([pair])
		await flushPromises()
		const done = moving.confirm()
		await flushPromises()

		await wrapper.findAll('[role="dialog"] button').find((button) => button.text() === 'Run in background')!.trigger('click')

		expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
		expect(moving.job.row()).toMatchObject({ status: 'running', detail: 'Moving 0 of 1 photo to Out…' })
		release()
		await done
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

	// spec: MOVE-004.40
	it('offers Retry in the report, which sends the failed files again in the background', async () => {
		let calls = 0
		const { wrapper, moving, single, sent, toasts } = mountDialogs({}, async (request) => request.map((files) => files.map(({ fileId, path }) => (calls++ === 0 ? { fileId, result: 'locked', replaced: false } : { fileId, result: 'moved', replaced: false, path, newFileId: fileId, etag: 'm' }))))
		moving.open([single])
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()
		await flushPromises()

		await wrapper.findAll('[role="dialog"] button').find((button) => button.text() === 'Retry')!.trigger('click')
		await flushPromises()

		expect(sent).toHaveLength(2)
		expect(moving.report.value).toBeNull()
		expect(toasts.at(-1)!.message).toBe('Moved IMG_2 to Out')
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
