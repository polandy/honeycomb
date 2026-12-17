// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Settings } from '../../../src/logic/settings.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import SettingsDialog from '../../../src/components/SettingsDialog.vue'
import StatisticsSettings from '../../../src/components/StatisticsSettings.vue'
import XmpSidecarSettings from '../../../src/components/XmpSidecarSettings.vue'
import { DEFAULT_SETTINGS } from '../../../src/logic/settings.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue, untranslatedText } from '../l10n/marked-catalogue.ts'
import { AppSettingsDialogStub, AppSettingsSectionStub } from './stubs.ts'

const MARK = TRANSLATED_MARK

/** The open dialog over the given settings. */
interface CacheActions {
	clearCache: () => Promise<void>
	cleanUp: () => Promise<void>
	copyVersion?: () => Promise<void>
	section?: string | null
}

const IDLE_CACHE: CacheActions = { clearCache: async () => {}, cleanUp: async () => {} }

function mountDialog(settings: Partial<Settings> = {}, gestureGuideSeen = false, admin = false, check: (root: string) => Promise<boolean> = async () => true, originalsProtected = false, cache: CacheActions = IDLE_CACHE) {
	return mount(SettingsDialog, {
		props: { open: true, settings: { ...DEFAULT_SETTINGS, ...settings }, gestureGuideSeen, admin, listFolders: async () => [], check, originalsProtected, copyVersion: async () => {}, ...cache },
		global: { stubs: { NcAppSettingsDialog: AppSettingsDialogStub, NcAppSettingsSection: AppSettingsSectionStub, FolderTree: true } },
	})
}

type Wrapper = ReturnType<typeof mountDialog>

const plain = (text: string) => text.replaceAll(MARK, '').trim()
const group = (wrapper: Wrapper, name: string) => wrapper.find(`[role="group"][aria-label="${MARK}${name}"]`)
const chips = (wrapper: Wrapper, name: string) => group(wrapper, name).findAll('.settings-dialog__extension').map((chip) => plain(chip.text()))
const switchOf = (wrapper: Wrapper, label: string) => wrapper.findAll('.checkbox-radio-switch').find((item) => plain(item.text()).startsWith(label))!.find('input')

/** Types the extension into the add field of the named list and submits it. */
async function addTo(wrapper: Wrapper, name: string, extension: string) {
	await group(wrapper, name).find(`input[aria-label="${MARK}Add extension"]`).setValue(extension)
	await group(wrapper, name).find('form').trigger('submit')
}

describe('SettingsDialog', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: SETTINGS-001.7, SETTINGS-001.28, STATS-001.2, SETTINGS-001.34
	it('shows the sections of the settings, all translated, with an XMP sidecars section of one switch', () => {
		const wrapper = mountDialog()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe(`${MARK}Settings`)
		expect(wrapper.findAll('h3').map((heading) => plain(heading.text()))).toEqual(['File types', 'Folder layout', 'Library', 'Duplicates', 'Loupe gestures', 'Keyboard', 'Moving photos', 'XMP sidecars', 'Statistics', 'Cache', 'About'])
		expect(wrapper.find('section#xmp-sidecars').findAll('.checkbox-radio-switch')).toHaveLength(1)
		expect(untranslatedText(wrapper.element as Element)).toEqual([...DEFAULT_SETTINGS.rawExtensions, ...DEFAULT_SETTINGS.renderedExtensions].map((extension) => `.${extension.toUpperCase()}`))
	})

	// spec: SETTINGS-001.30
	it('lists the library roots and drops one through the settings update', async () => {
		const wrapper = mountDialog({ libraryRoots: ['/Photos', '/Archive'] })
		const roots = wrapper.find('section#library')

		expect(roots.findAll('.library-roots__root-name').map((each) => each.text())).toEqual(['/Photos', '/Archive'])

		await roots.findAll('button').find((each) => each.attributes('aria-label') === `${MARK}Remove /Photos`)!.trigger('click')

		expect(wrapper.emitted('update')).toEqual([[{ libraryRoots: ['/Archive'] }]])
	})

	// spec: SETTINGS-001.30
	it('adds the folder chosen in the tree as a root when the server takes it', async () => {
		const check = vi.fn(async (_root: string) => true)
		const wrapper = mountDialog({ libraryRoots: ['/Photos'] }, false, false, check)
		const library = wrapper.find('section#library')

		wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Archive')
		await flushPromises()
		await library.findAll('button').find((each) => each.text() === `${MARK}Add as root`)!.trigger('click')
		await flushPromises()

		expect(wrapper.findComponent(FolderTree).props()).toMatchObject({ single: true })
		expect(check).toHaveBeenCalledWith('/Archive')
		expect(wrapper.emitted('update')).toEqual([[{ libraryRoots: ['/Photos', '/Archive'] }]])
	})

	// spec: SETTINGS-001.30
	it('says why a folder is not added: nested, or not on the own storage', async () => {
		const wrapper = mountDialog({ libraryRoots: ['/Photos'] }, false, false, async () => false)
		const library = wrapper.find('section#library')
		const press = async (path: string) => {
			wrapper.findComponent(FolderTree).vm.$emit('toggle', path)
			await flushPromises()
			await library.findAll('button').find((each) => each.text() === `${MARK}Add as root`)!.trigger('click')
			await flushPromises()
		}

		await press('/Photos/Italy')
		expect(library.find('[role="alert"]').text()).toContain('lies inside the root /Photos')

		await press('/Shared')
		expect(library.find('[role="alert"]').text()).toContain('is not in your own files')
		expect(wrapper.emitted('update')).toBeUndefined()
	})

	// spec: SETTINGS-001.35
	it('refuses a root, a folder inside one and a folder holding one in the tree, each with its reason', () => {
		const wrapper = mountDialog({ libraryRoots: ['/Photos/2019', '/Archive'] })
		const note = wrapper.findComponent(FolderTree).props('disabledNote') as (path: string) => string | null

		expect(note('/Archive')).toBe(`${MARK}Already a root`)
		expect(note('/Archive/2020')).toBe(`${MARK}Inside the root /Archive`)
		expect(note('/Photos')).toBe(`${MARK}Holds the root /Photos/2019`)
		expect(note('/Photos/2020')).toBeNull()
		expect(note('/Archive2')).toBeNull()
	})

	// spec: SETTINGS-001.42
	it('lists the duplicate folder priority in order and moves and drops a folder through the settings update', async () => {
		const wrapper = mountDialog({ duplicateFolders: ['/Photos/Originals', '/Backup'] })
		const section = wrapper.find('section#duplicates')
		const press = (label: string) => section.findAll('button').find((each) => each.attributes('aria-label') === `${MARK}${label}`)!.trigger('click')

		expect(section.findAll('.duplicate-folders__name').map((each) => each.text())).toEqual(['/Photos/Originals', '/Backup'])

		await press('Move /Backup up')
		await press('Remove /Photos/Originals')

		expect(wrapper.emitted('update')).toEqual([[{ duplicateFolders: ['/Backup', '/Photos/Originals'] }], [{ duplicateFolders: ['/Backup'] }]])
	})

	// spec: SETTINGS-001.42
	it('adds the folder chosen in the tree at the end of the priority', async () => {
		const wrapper = mountDialog({ duplicateFolders: ['/Photos/Originals'] })
		const section = wrapper.find('section#duplicates')

		wrapper.findAllComponents(FolderTree)[1]!.vm.$emit('toggle', '/Backup')
		await flushPromises()
		await section.findAll('button').find((each) => each.text() === `${MARK}Add folder`)!.trigger('click')

		expect(wrapper.emitted('update')).toEqual([[{ duplicateFolders: ['/Photos/Originals', '/Backup'] }]])
	})

	// spec: SETTINGS-001.42
	it('says when no folder is preferred and offers no move at the ends', () => {
		expect(mountDialog().find('section#duplicates').text()).toContain(`${MARK}No preferred folder yet.`)
		const wrapper = mountDialog({ duplicateFolders: ['/A', '/B'] })
		const disabled = (label: string) => wrapper.find('section#duplicates').findAll('button').find((each) => each.attributes('aria-label') === `${MARK}${label}`)!.attributes('disabled')

		expect(disabled('Move /A up')).toBeDefined()
		expect(disabled('Move /B down')).toBeDefined()
		expect(disabled('Move /A down')).toBeUndefined()
	})

	// spec: SETTINGS-001.7
	it('emits the closing of the dialog', async () => {
		const wrapper = mountDialog()

		wrapper.findComponent(AppSettingsDialogStub).vm.$emit('update:open', false)

		expect(wrapper.emitted('update:open')).toEqual([[false]])
	})

	// spec: SETTINGS-001.22
	it('asks to show the gesture guide again; the hint follows whether it was seen', async () => {
		const unseen = mountDialog({}, false)
		const hint = (wrapper: Wrapper) => plain(wrapper.find('#gesture-guide-hint').text())
		expect(hint(unseen)).toBe('Shows the next time you open the loupe')
		expect(hint(mountDialog({}, true))).toBe('The card with the swipes, tap zones and keys from the first loupe opening')

		const button = unseen.findAll('button').find((item) => plain(item.text()) === 'Show the gesture guide')!
		expect(button.attributes('aria-describedby')).toBe('gesture-guide-hint')
		await button.trigger('click')

		expect(unseen.emitted('showGestureGuide')).toHaveLength(1)
	})

	// spec: SETTINGS-001.25
	it('asks to clear the cache, with a hint on what that does', async () => {
		let clears = 0
		const wrapper = mountDialog({}, false, false, undefined, false, { ...IDLE_CACHE, clearCache: async () => void clears++ })
		const button = wrapper.findAll('button').find((item) => plain(item.text()) === 'Clear cache')!
		expect(button.attributes('aria-describedby')).toBe('clear-cache-hint')
		expect(plain(wrapper.find('#clear-cache-hint').text())).toBe('Removes what honeycomb remembers of the sidecars and photos it read; it reads them again on the next visit. Sidecars and decisions stay.')

		await button.trigger('click')

		expect(clears).toBe(1)
	})

	// spec: SETTINGS-001.38
	it('shows Clear cache busy until the cache answered, and takes no second press meanwhile', async () => {
		let release = () => {}
		let clears = 0
		const wrapper = mountDialog({}, false, false, undefined, false, { ...IDLE_CACHE, clearCache: () => (clears++, new Promise<void>((resolve) => (release = resolve))) })
		const button = () => wrapper.get('button[aria-describedby="clear-cache-hint"]')

		await button().trigger('click')
		await button().trigger('click')

		expect(clears).toBe(1)
		expect([plain(button().text()), button().attributes('aria-busy')]).toEqual(['Clearing the cache…', 'true'])
		release()
		await flushPromises()
		expect([plain(button().text()), button().attributes('aria-busy')]).toEqual(['Clear cache', undefined])
	})

	// spec: STATS-001.1, STATS-001.3
	it('passes the statistics section\'s change on and has no reset to pass', () => {
		const wrapper = mountDialog({ keepStatistics: false })
		const section = wrapper.findComponent(StatisticsSettings)
		expect(section.props('settings')).toMatchObject({ keepStatistics: false })

		section.vm.$emit('update', { keepStatistics: true })

		expect(wrapper.emitted('update')).toEqual([[{ keepStatistics: true }]])
		expect(Object.keys(section.emitted())).not.toContain('reset')
		expect(section.findAll('button')).toEqual([])
	})

	// spec: SETTINGS-001.34
	it('passes the XMP sidecars section\'s change on', () => {
		const wrapper = mountDialog({ writeFlagsToXmp: false })
		const section = wrapper.findComponent(XmpSidecarSettings)
		expect(section.props('settings')).toMatchObject({ writeFlagsToXmp: false })

		section.vm.$emit('update', { writeFlagsToXmp: true })

		expect(wrapper.emitted('update')).toEqual([[{ writeFlagsToXmp: true }]])
	})

	// spec: SETTINGS-001.27
	it('offers an admin to clean up the orphaned data, with a hint on what that does', async () => {
		let cleanUps = 0
		const wrapper = mountDialog({}, false, true, undefined, false, { ...IDLE_CACHE, cleanUp: async () => void cleanUps++ })
		const button = wrapper.findAll('button').find((item) => plain(item.text()) === 'Clean up orphaned data')!
		expect(button.attributes('aria-describedby')).toBe('clean-up-hint')
		expect(plain(wrapper.find('#clean-up-hint').text())).toBe('Removes the picks and rejects of files that were deleted or lie in a trash bin, for every user.')

		await button.trigger('click')

		expect(cleanUps).toBe(1)
	})

	// spec: SETTINGS-001.38
	it('shows Clean up orphaned data busy until the server answered, and takes no second press meanwhile', async () => {
		let release = () => {}
		let cleanUps = 0
		const wrapper = mountDialog({}, false, true, undefined, false, { ...IDLE_CACHE, cleanUp: () => (cleanUps++, new Promise<void>((resolve) => (release = resolve))) })
		const button = () => wrapper.get('button[aria-describedby="clean-up-hint"]')

		await button().trigger('click')
		await button().trigger('click')

		expect(cleanUps).toBe(1)
		expect([plain(button().text()), button().attributes('aria-busy')]).toEqual(['Cleaning up…', 'true'])
		release()
		await flushPromises()
		expect([plain(button().text()), button().attributes('aria-busy')]).toEqual(['Clean up orphaned data', undefined])
	})

	// spec: DELETE-002.37
	it('says in a General section first that deleting and moving is off while originals are protected, and shows no such section otherwise', () => {
		const wrapper = mountDialog({}, false, false, async () => true, true)
		const first = wrapper.find('section')

		expect(first.attributes('id')).toBe('general')
		expect(first.find('h3').text()).toBe(`${MARK}General`)
		expect(first.find('p').text()).toBe(`${MARK}Deleting and moving is turned off by the administrator.`)
		expect(mountDialog().find('#general').exists()).toBe(false)
	})

	// spec: SETTINGS-001.27
	it('offers no clean-up to another user', () => {
		const wrapper = mountDialog()

		expect(wrapper.findAll('button').some((item) => plain(item.text()) === 'Clean up orphaned data')).toBe(false)
		expect(wrapper.find('#clean-up-hint').exists()).toBe(false)
	})

	// spec: SETTINGS-001.8
	it('lists the extensions and removes one', async () => {
		const wrapper = mountDialog({ rawExtensions: ['nef', 'cr3', 'dng'] })
		expect(chips(wrapper, 'RAW extensions')).toEqual(['.NEF', '.CR3', '.DNG'])

		// spec: APP-002.9
		expect(wrapper.find(`button[aria-label="${MARK}Remove CR3"]`).attributes('data-tip')).toBe(`${MARK}Remove CR3`)
		await wrapper.find(`button[aria-label="${MARK}Remove CR3"]`).trigger('click')

		expect(wrapper.emitted('update')).toEqual([[{ rawExtensions: ['nef', 'dng'] }]])
	})

	// spec: SETTINGS-001.8
	it('keeps the last extension of a list', () => {
		const wrapper = mountDialog({ renderedExtensions: ['jpg'] })

		expect(wrapper.find(`button[aria-label="${MARK}Remove JPG"]`).attributes('disabled')).toBe('')
	})

	// spec: SETTINGS-001.8
	it('adds an extension and clears the field', async () => {
		const wrapper = mountDialog()

		await addTo(wrapper, 'Rendered extensions', '.tif')

		expect(wrapper.emitted('update')).toEqual([[{ renderedExtensions: [...DEFAULT_SETTINGS.renderedExtensions, 'tif'] }]])
		expect((group(wrapper, 'Rendered extensions').find('input').element as HTMLInputElement).value).toBe('')
	})

	it.each([
		['', 'Type an extension.'],
		['xmp', 'Sidecars are paired with their photo, they cannot be a photo type.'],
		['tar.gz', 'An extension has only letters and digits.'],
		['nef', '.NEF is already in this list.'],
		['jpg', '.JPG is already in the other list.'],
	])('refuses %j and says why until the next try', async (extension, reason) => {
		const wrapper = mountDialog()

		await addTo(wrapper, 'RAW extensions', extension)

		expect(wrapper.emitted('update')).toBeUndefined()
		expect(plain(group(wrapper, 'RAW extensions').find('.settings-dialog__error').text())).toBe(reason)
		await addTo(wrapper, 'RAW extensions', 'xyz')
		expect(group(wrapper, 'RAW extensions').find('.settings-dialog__error').exists()).toBe(false)
	})

	// spec: SETTINGS-001.9
	it('switches to separate subfolders with the default names and back', async () => {
		const wrapper = mountDialog()
		expect(wrapper.find(`input[aria-label="${MARK}RAW folder"]`).exists()).toBe(false)

		await wrapper.find('input[type="radio"][value="separate-subfolders"]').setValue(true)

		expect(wrapper.emitted('update')).toEqual([[{ folderMode: { kind: 'separate-subfolders', rawSubfolder: 'RAW', renderedSubfolder: 'JPG' } }]])
	})

	// spec: SETTINGS-001.9
	it('changes the subfolder names, an empty one back to its default', async () => {
		const wrapper = mountDialog({ folderMode: { kind: 'separate-subfolders', rawSubfolder: 'Raws', renderedSubfolder: 'Out' } })
		expect(wrapper.text()).toContain(`${MARK}Folder names are matched ignoring case.`)

		await wrapper.find(`input[aria-label="${MARK}Rendered folder"]`).setValue('JPEG')
		await wrapper.find(`input[aria-label="${MARK}RAW folder"]`).setValue(' ')
		await wrapper.find('input[type="radio"][value="same-folder"]').setValue(true)

		expect(wrapper.emitted('update')).toEqual([
			[{ folderMode: { kind: 'separate-subfolders', rawSubfolder: 'Raws', renderedSubfolder: 'JPEG' } }],
			[{ folderMode: { kind: 'separate-subfolders', rawSubfolder: 'RAW', renderedSubfolder: 'Out' } }],
			[{ folderMode: { kind: 'same-folder' } }],
		])
	})

	// spec: SETTINGS-001.10
	it.each([
		['Show singles', 'showSingles'],
		['Auto-advance to the next undecided photo', 'autoAdvance'],
		['Show flag buttons', 'flagButtonsShown'],
		['Mirror the loupe controls', 'mirrorControls'],
		['Pin the filmstrip', 'filmstripPinned'],
		['Pin the rating row', 'ratingRowPinned'],
		['Vi keys', 'viKeys'],
	] as const)('turns %s on and off', async (label, key) => {
		const wrapper = mountDialog({ [key]: true })

		await switchOf(wrapper, label).setValue(false)

		expect(wrapper.emitted('update')).toEqual([[{ [key]: false }]])
	})

	// spec: SETTINGS-001.40
	it('offers Flag buttons Reject and Next, the default, and Pick, Unflag, Reject', async () => {
		const wrapper = mountDialog()
		const choice = wrapper.find(`select[aria-label="${MARK}Flag buttons"]`)
		expect((choice.element as HTMLSelectElement).value).toBe('rejectNext')
		expect(choice.findAll('option').map((option) => option.text())).toEqual([`${MARK}Reject and Next`, `${MARK}Pick, Unflag, Reject`])

		await choice.setValue('pickUnflagReject')

		expect(wrapper.emitted('update')).toEqual([[{ flagButtons: 'pickUnflagReject' }]])
	})

	// spec: SETTINGS-001.10
	it('sets what each swipe does, Nothing turning it off', async () => {
		const wrapper = mountDialog()
		const up = wrapper.find(`select[aria-label="${MARK}Swipe up"]`)
		expect((up.element as HTMLSelectElement).value).toBe('picked')

		await up.setValue('')
		await wrapper.find(`select[aria-label="${MARK}Swipe down"]`).setValue('picked')

		expect(wrapper.emitted('update')).toEqual([[{ swipes: { up: null, down: 'rejected' } }], [{ swipes: { up: 'picked', down: 'picked' } }]])
	})

	// spec: SETTINGS-001.20
	it('passes on a change in Moving photos', async () => {
		const wrapper = mountDialog({ moveFavourites: ['/Photos/Best'] })

		await wrapper.find(`button[aria-label="${MARK}Remove favourite /Photos/Best"]`).trigger('click')

		expect(wrapper.emitted('update')).toEqual([[{ moveFavourites: [] }]])
	})

	/** Puts the page's root element with the given versions on the page. */
	function pageVersion(version: string, nextcloud?: string) {
		document.body.replaceChildren()
		const root = document.createElement('div')
		root.setAttribute('data-version', version)
		if (nextcloud !== undefined) {
			root.setAttribute('data-nextcloud-version', nextcloud)
		}
		document.body.append(root)
	}

	const aboutOf = (wrapper: Wrapper) => wrapper.findAll('section').find((section) => plain(section.find('h3').text()) === 'About')!

	// spec: SETTINGS-001.43
	it('shows the version, the Nextcloud version and the links in About', () => {
		pageVersion('0.15.10', '32.0.3')

		const about = aboutOf(mountDialog())

		expect(plain(about.text())).toContain('0.15.10')
		expect(plain(about.text())).toContain('Nextcloud 32.0.3')
		expect(about.findAll('a').map((link) => [plain(link.text()), link.attributes('href')])).toEqual([
			["What's new in 0.15.10", 'https://github.com/polandy/honeycomb/releases/tag/v0.15.10'],
			['Report a problem', 'https://github.com/polandy/honeycomb/issues'],
		])
	})

	// spec: SETTINGS-001.44
	it('says the version is unknown when the page names none', () => {
		pageVersion('')

		const about = aboutOf(mountDialog())

		expect(plain(about.text())).toContain('Version unknown. Reload the page; if it stays, tell your admin.')
		expect(about.findAll('button')).toHaveLength(0)
	})

	// spec: SETTINGS-001.43
	it('copies the version when Copy version is pressed', async () => {
		pageVersion('0.15.0', '32.0.3')
		const copyVersion = vi.fn(async () => {})
		const about = aboutOf(mountDialog({}, false, false, undefined, false, { ...IDLE_CACHE, copyVersion }))

		await about.findAll('button').find((button) => plain(button.text()) === 'Copy version')!.trigger('click')

		expect(copyVersion).toHaveBeenCalledOnce()
	})
})
