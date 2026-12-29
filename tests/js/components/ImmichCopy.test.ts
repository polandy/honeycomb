// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { CheckAnswer } from '../../../src/logic/immich-copy-plan.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImmichCopyDialog from '../../../src/components/ImmichCopyDialog.vue'
import ImmichCopyPanel from '../../../src/components/ImmichCopyPanel.vue'
import ImmichRemoveConfirm from '../../../src/components/ImmichRemoveConfirm.vue'
import { fakeCopy, flushed, SELECTION } from '../immich-copy-fixtures.ts'
import { DialogStub } from './stubs.ts'

let wrappers: VueWrapper[] = []

afterEach(() => {
	wrappers.forEach((each) => each.unmount())
	wrappers = []
})

/** The dialog and the panel of one copy, the dialog opened on the trip. */
async function mounted(options: Parameters<typeof fakeCopy>[0] = {}, album: string | null = 'Summer trip') {
	const faked = fakeCopy(options)
	const openFolder = vi.fn()
	const dialog = mount(ImmichCopyDialog, { props: { flow: faked.copy.flow }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	const panel = mount(ImmichCopyPanel, { props: { job: faked.copy.job, openFolder, removeAllowed: faked.copy.confirm.allowed, remove: faked.copy.removeVerified } })
	const confirm = mount(ImmichRemoveConfirm, { props: { confirm: faked.copy.confirm }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	wrappers.push(dialog, panel, confirm)
	await faked.copy.flow.start('family', SELECTION, album)
	await flushPromises()
	return { ...faked, dialog, panel, confirm, openFolder }
}

/** The button whose text is `text`. */
function button(wrapper: VueWrapper, text: string) {
	const found = wrapper.findAll('button').find((each) => each.text().trim() === text)
	if (found === undefined) {
		throw new Error(`No button ${text} in ${wrapper.text()}`)
	}
	return found
}

describe('the move to Nextcloud dialog', () => {
	// spec: IMMICH-008.3, IMMICH-008.4, IMMICH-008.24
	it('shows the destination with the default pattern, the landing folder, the notes and the removal as the step after the verify', async () => {
		const { dialog } = await mounted()

		expect(dialog.find('[role="dialog"]').attributes('name')).toBe('Move 3 photos to Nextcloud')
		expect(dialog.find('[aria-current="step"]').text()).toBe('1 · Destination')
		expect(dialog.find('.immich-copy__later').text()).toBe('4 · Remove from Immich after the verify, confirmed separately')
		expect(dialog.find('[role="radio"][aria-checked="true"]').text()).toBe('By month and event')
		expect(dialog.find('.immich-copy-destination__landing').text()).toBe('/Photos/2026/07_July/Summer-trip/3 photos')
		expect(dialog.text()).toContain('1 RAW+JPEG pair moves whole.')
		expect(dialog.text()).toContain('1 rejected photo is left out.')
	})

	// spec: IMMICH-008.5
	it('says why Next waits without an event, and names a broken custom pattern', async () => {
		const { dialog, copy } = await mounted({}, null)

		expect(dialog.find('.immich-copy__why').text()).toBe('Name the event, e.g. Zoo')
		expect(button(dialog, 'Next: new names').attributes('aria-disabled')).toBe('true')
		await button(dialog, 'Custom').trigger('click')
		await dialog.find('input[aria-label="Custom pattern"]').setValue('{nope}.{ext}')
		expect(dialog.find('.immich-copy-destination__problem').text()).not.toBe('')
		expect(dialog.find('.immich-copy__why').text()).toBe('Fix the pattern first')
		await dialog.find('#immich-copy-event').setValue('Zoo')
		copy.flow.pattern.value = 'keep'
		await flushPromises()
		expect(dialog.find('.immich-copy__why').exists()).toBe(false)
		await button(dialog, 'Change').trigger('click')
		expect(dialog.find('.immich-copy-destination__tree').exists()).toBe(true)
	})

	// spec: IMMICH-008.10, IMMICH-008.20
	it('lists the new names by folder with their states, lets a conflict be skipped, and confirms what it copies', async () => {
		const answers: CheckAnswer[] = [{ state: 'new', suffix: null }, { state: 'conflict', suffix: 2 }, { state: 'identical', suffix: null }]
		const { dialog, copies } = await mounted({ answers: (pictures) => pictures.map((_, index) => answers[index]!) })

		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()

		const rows = dialog.findAll('.immich-copy-names__row')
		expect(rows.map((row) => row.attributes('data-state'))).toEqual(['new', 'conflict', 'identical'])
		expect(rows[1]!.find('.immich-copy-names__new').text()).toBe('20260801-090211_Summer-trip_1234-2.RAF')
		expect(rows[1]!.find('.immich-copy-names__files').text()).toBe('RAF, JPG, RAF.xmp · 6.3 kB')
		expect(rows[2]!.text()).toContain('Already in Nextcloud · identical')
		await button(dialog, 'Skip').trigger('click')
		expect(dialog.findAll('.immich-copy-names__row')[1]!.attributes('data-state')).toBe('skipped')
		await button(dialog, 'Conflicts 1').trigger('click')
		expect(dialog.findAll('.immich-copy-names__row')).toHaveLength(1)

		await button(dialog, 'Next: confirm').trigger('click')
		expect(dialog.text()).toContain('1 photo, 1 files')
		expect(dialog.text()).toContain('2 photos already in Nextcloud or skipped')
		expect(dialog.text()).toContain('When the copy is verified, you can remove these photos from Immich.')
		await button(dialog, 'Copy 1 photo to Nextcloud').trigger('click')
		await flushed()

		expect(copies.map(({ conflict }) => conflict)).toEqual(['suffix', 'skip', 'suffix'])
		expect(dialog.find('.immich-copy').exists()).toBe(false)
	})

	// spec: IMMICH-008.32, IMMICH-008.33
	it('says where a photo was copied before and takes it in on Copy again', async () => {
		const { dialog } = await mounted({ answers: (pictures) => pictures.map((_, index) => (index === 0 ? { state: 'new', suffix: null, before: 'Old/zoo.jpg' } : { state: 'new', suffix: null })) })
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		const row = () => dialog.findAll('.immich-copy-names__row')[0]!

		expect(row().text()).toContain('Copied before')
		expect(row().find('.immich-copy-names__before code').text()).toBe('/Old/zoo.jpg')
		expect(button(dialog, 'Not copied 1').exists()).toBe(true)
		await button(dialog, 'Copy again').trigger('click')

		expect([row().attributes('data-state'), row().find('.immich-copy-names__before').exists()]).toEqual(['new', false])
		expect(document.activeElement).toBe(row().element)
	})

	it('refuses to go on into a target that takes no new file', async () => {
		const { dialog } = await mounted({ writable: false })

		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()

		expect(dialog.find('[role="alert"]').text()).toBe('No permission to create files in /Photos. Go back and choose another folder.')
		expect(button(dialog, 'Next: confirm').attributes('aria-disabled')).toBe('true')
		await button(dialog, 'Back').trigger('click')
		expect(dialog.find('[aria-current="step"]').text()).toBe('1 · Destination')
	})
})

describe('the copy panel', () => {
	// spec: IMMICH-008.22, IMMICH-009.2
	it('ends partial with each failed photo\'s reason, the removal of the verified ones offered, Try again and Open folder', async () => {
		const { dialog, panel, copies, openFolder } = await mounted({ copy: (request) => (request.picture.name.endsWith('4402') ? { status: 'failed', folder: '', files: [], reason: 'checksum' } : { status: 'verified', folder: `Photos/${request.picture.folder}`, files: [`${request.picture.name}.jpg`] }) })
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(dialog, 'Next: confirm').trigger('click')
		await button(dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()

		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Copied 2 photos to Nextcloud · 1 failed')
		expect(panel.classes()).toContain('immich-copy-panel--warn')
		expect(panel.findAll('li[data-state]').map((row) => row.attributes('data-state'))).toEqual(['verified', 'verified', 'failed'])
		expect(panel.find('li[data-state="failed"]').text()).toContain('Checksum differs from Immich’s. Nothing was kept. Stays in Immich.')
		expect(panel.find('li[data-state="verified"] code').text()).toBe('/Photos/2026/07_July/Summer-trip/20260731-101500_Summer-trip_0123.jpg')
		expect(panel.find('.immich-copy-panel__remove').text()).toContain('2 photos have a verified copy in Nextcloud. Nothing has left Immich.')
		expect(button(panel, 'Remove 2 from Immich…').attributes('aria-disabled')).toBeUndefined()
		expect(button(panel, 'Keep in Immich').exists()).toBe(true)

		await button(panel, 'Open folder').trigger('click')
		expect(openFolder).toHaveBeenCalledWith('/Photos')
		await button(panel, 'Try again (1)').trigger('click')
		await flushed()
		expect(copies).toHaveLength(4)
		await button(panel, 'Dismiss').trigger('click')
		expect(panel.find('.immich-copy-panel').exists()).toBe(false)
	})

	// spec: IMMICH-008.23
	it('offers Resume for a run a reload paused and finishes it', async () => {
		const stored: Record<string, string> = {}
		stored['honeycomb.immichCopy.alice'] = JSON.stringify({ version: 1, runId: 'r', connectionId: 'family', target: '/Photos', items: [
			{ key: 'a', label: 'A.jpg', folder: 'f', name: 'a', members: [{ assetId: 'a', extension: 'jpg' }], sidecar: null, conflict: 'suffix', bytes: 1, state: 'verified', reason: null, path: 'Photos/f/a.jpg' },
			{ key: 'b', label: 'B.jpg', folder: 'f', name: 'b', members: [{ assetId: 'b', extension: 'jpg' }], sidecar: null, conflict: 'suffix', bytes: 1, state: 'copying', reason: null, path: null },
		] })
		const reloaded = fakeCopy({ stored })
		const panel = mount(ImmichCopyPanel, { props: { job: reloaded.copy.job, openFolder: () => {} } })
		wrappers.push(panel)

		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Paused: copied 1 of 2 photos to Nextcloud')
		await button(panel, 'Resume').trigger('click')
		await flushed()

		expect(reloaded.copies.map(({ picture }) => picture.name)).toEqual(['b'])
		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Copied 2 photos to Nextcloud · ready to remove from Immich')
		expect(panel.classes()).toContain('immich-copy-panel--ok')
	})

	// spec: IMMICH-009.3, IMMICH-009.21, IMMICH-009.4, IMMICH-009.10, IMMICH-009.15
	it('confirms in red with the focus on Cancel, sends nothing on Cancel, then removes only the verified pictures whole', async () => {
		const { dialog, panel, confirm, removals } = await mounted({
			copy: (request) => (request.picture.name.endsWith('4402') ? { status: 'failed', folder: '', files: [], reason: 'checksum' } : { status: 'verified', folder: `Photos/${request.picture.folder}`, files: [`${request.picture.name}.jpg`] }),
			writeCheck: (assetIds) => ({ assets: assetIds.map((assetId) => ({ assetId, updatedAt: 'u', rating: null, favorite: false, trashed: false, archived: false, sharedAlbum: assetId === 'r' ? { name: 'Family', others: 3 } : null, stackSize: null })), canDelete: true }),
		})
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(dialog, 'Next: confirm').trigger('click')
		await button(dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()

		await button(panel, 'Remove 2 from Immich…').trigger('click')
		await flushed()
		expect(confirm.find('[role="dialog"]').attributes('name')).toBe('Remove 2 photos from Immich?')
		expect(confirm.text()).toContain('They go to Immich’s trash and can be restored there for 30 days.')
		expect(confirm.text()).toContain('Pairs and live photos leave whole.')
		expect(confirm.text()).toContain('A live photo copied without its motion part stays in Immich.')
		expect(confirm.text()).toContain('In the shared album “Family”: they disappear there for 3 other people too.')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		expect(button(confirm, 'Remove 2 from Immich').classes()).toContain('confirm-dialog__confirm--danger')
		await button(confirm, 'Cancel').trigger('click')
		await flushed()
		expect(confirm.find('[role="dialog"]').exists()).toBe(false)
		expect(removals).toEqual([])

		await button(panel, 'Remove 2 from Immich…').trigger('click')
		await flushed()
		await button(confirm, 'Remove 2 from Immich').trigger('click')
		await flushed()

		expect(removals).toEqual([['p1', 'r', 'j']])
		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Moved 2 photos to Nextcloud · removed from Immich')
		expect(panel.findAll('li[data-removal]').map((row) => row.attributes('data-removal'))).toEqual(['removed', 'removed'])
	})

	// spec: IMMICH-009.23
	it('says while a restore runs that a reload ends it, not that it resumes', async () => {
		const stored = { 'honeycomb.immichCopy.alice': JSON.stringify({ version: 2, runId: 'r', connectionId: 'family', target: '', items: [], removal: [{ key: 'x', label: 'X.jpg', assetIds: ['x'], state: 'removed', reason: null }], kept: false }) }
		const { copy } = fakeCopy({ stored, restore: () => new Promise(() => {}) })
		const panel = mount(ImmichCopyPanel, { props: { job: copy.job, openFolder: () => {} } })
		wrappers.push(panel)

		await button(panel, 'Restore in Immich').trigger('click')

		expect(panel.find('.immich-copy-panel__hint').text()).toBe('You can go on culling. A reload stops the restore; Restore in Immich then takes back the rest.')
	})

	// spec: IMMICH-009.22
	it('restores also while the admin protects the originals', async () => {
		const stored = { 'honeycomb.immichCopy.alice': JSON.stringify({ version: 2, runId: 'r', connectionId: 'family', target: '', items: [], removal: [{ key: 'x', label: 'X.jpg', assetIds: ['x'], state: 'removed', reason: null }], kept: false }) }
		const { copy, restores } = fakeCopy({ stored, protect: true })
		const panel = mount(ImmichCopyPanel, { props: { job: copy.job, openFolder: () => {}, removeAllowed: copy.confirm.allowed } })
		wrappers.push(panel)

		await button(panel, 'Restore in Immich').trigger('click')
		await flushed()

		expect([copy.confirm.allowed, restores]).toEqual([false, [['x']]])
	})

	// spec: IMMICH-009.23
	it('does not count a photo gone from Immich\'s trash as in it, and still lets the next try look for it', async () => {
		const removal = ['x', 'y'].map((key) => ({ key, label: `${key}.jpg`, assetIds: [key], state: 'removed', reason: null }))
		const stored = { 'honeycomb.immichCopy.alice': JSON.stringify({ version: 2, runId: 'r', connectionId: 'family', target: '', items: [], removal, kept: false }) }
		const gone = new Set(['x'])
		const { copy } = fakeCopy({ stored, restore: (assetIds) => assetIds.map((assetId) => ({ assetId, state: 'removed', reason: gone.has(assetId) ? 'gone' : 'failed' })) })
		const panel = mount(ImmichCopyPanel, { props: { job: copy.job, openFolder: () => {} } })
		wrappers.push(panel)

		await button(panel, 'Restore in Immich').trigger('click')
		await flushed()

		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Could not restore the photos in Immich')
		expect(panel.find('.immich-copy-panel__restore').text()).toContain('Removed 1 photo from Immich. It is in Immich’s trash for 30 days.')
		gone.add('y')
		await button(panel, 'Restore in Immich').trigger('click')
		await flushed()
		expect(panel.find('.immich-copy-panel__restore').text()).toBe('Restore in Immich')
		expect(panel.findAll('li[data-removal="removed"]').map((row) => row.findAll('span').map((part) => part.text()))).toEqual(['x', 'y'].map((key) => [`${key}.jpg`, 'Not restored', 'Immich no longer holds this photo in its trash.']))
	})

	// spec: IMMICH-009.22, IMMICH-009.23
	it('offers Restore in Immich once photos left, names one that did not come back, then offers the removal again', async () => {
		let gone = true
		const { dialog, panel, confirm, restores } = await mounted({ restore: (assetIds) => assetIds.map((assetId) => (assetId === 'p1' && gone ? { assetId, state: 'removed', reason: 'noAnswer' } : { assetId, state: 'restored' })) })
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(dialog, 'Next: confirm').trigger('click')
		await button(dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()
		expect(panel.text()).not.toContain('Restore in Immich')
		await button(panel, 'Remove 3 from Immich…').trigger('click')
		await flushed()
		await button(confirm, 'Remove 3 from Immich').trigger('click')
		await flushed()

		expect(panel.find('.immich-copy-panel__restore').text()).toContain('Removed 3 photos from Immich. They are in Immich’s trash for 30 days.')
		await button(panel, 'Restore in Immich').trigger('click')
		await flushed()
		expect(panel.find('li[data-removal="removed"]').text()).toContain('No answer in time: the photo may be back in Immich; the next try checks it.')
		gone = false
		await button(panel, 'Restore in Immich').trigger('click')
		await flushed()

		expect(restores.map((ids) => ids.length)).toEqual([5, 1])
		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Copied 3 photos to Nextcloud · restored in Immich')
		expect(button(panel, 'Remove 3 from Immich…').exists()).toBe(true)
		expect(panel.text()).not.toContain('Restore in Immich')
		expect(panel.text()).not.toContain('Keep in Immich')
	})

	// spec: IMMICH-009.5
	it('disables the removal for a key without asset.delete', async () => {
		const { dialog, panel, confirm, removals } = await mounted({ writeCheck: () => ({ assets: [], canDelete: false }) })
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(dialog, 'Next: confirm').trigger('click')
		await button(dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()

		await button(panel, 'Remove 3 from Immich…').trigger('click')
		await flushed()

		expect(confirm.find('[role="alert"]').text()).toBe('Your API key lacks asset.delete; the photos stay in Immich.')
		expect(button(confirm, 'Remove 3 from Immich').attributes('aria-disabled')).toBe('true')
		await button(confirm, 'Remove 3 from Immich').trigger('click')
		expect(removals).toEqual([])
	})

	// spec: IMMICH-009.6, IMMICH-009.16
	it('ends as a copy on Keep in Immich, and hides the removal while the originals are protected', async () => {
		const { dialog, panel } = await mounted()
		await button(dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(dialog, 'Next: confirm').trigger('click')
		await button(dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()

		await button(panel, 'Keep in Immich').trigger('click')

		expect(panel.find('.immich-copy-panel__headline').text()).toBe('Copied 3 photos to Nextcloud · kept in Immich')
		expect(button(panel, 'Remove 3 from Immich…').exists()).toBe(true)
		expect(panel.findAll('button').some((each) => each.text() === 'Keep in Immich')).toBe(false)

		const shielded = await mounted({ protect: true })
		await button(shielded.dialog, 'Next: new names').trigger('click')
		await flushPromises()
		await button(shielded.dialog, 'Next: confirm').trigger('click')
		await button(shielded.dialog, 'Copy 3 photos to Nextcloud').trigger('click')
		await flushed()
		expect(shielded.panel.find('.immich-copy-panel__remove').exists()).toBe(false)
		expect(shielded.panel.text()).not.toContain('from Immich…')
	})
})
