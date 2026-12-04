// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { getLocale, setLocale } from '@nextcloud/l10n'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import FolderPicker from '../../../src/components/FolderPicker.vue'
import { n, t } from '../../../src/shared/l10n.ts'
import { listingEntry } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const FOLDERS = 1100
const PHOTOS = 1200
const ESCAPED = /&#|&amp;|&lt;|&quot;/

describe('translated numbers under an apostrophe locale', () => {
	let locale = ''
	beforeEach(() => {
		locale = getLocale()
		setLocale('de-CH')
	})
	afterEach(() => setLocale(locale))

	it('shows the folder picker count and cap warning with a plain apostrophe', async () => {
		const entries = Array.from({ length: PHOTOS }, (_, index) => listingEntry(index + 1, `/Trip/Day ${index % FOLDERS}/IMG_${index}.JPG`))
		const wrapper = mount(FolderPicker, {
			props: {
				current: { paths: ['/Trip'], subfolders: true },
				listFolders: () => Promise.resolve([]),
				listEntries: () => Promise.resolve({ entries, truncated: true }),
			},
			global: { stubs: { NcDialog: DialogStub } },
		})
		await flushPromises()

		const text = wrapper.text()
		expect(text).toContain("1'200 photos in 1'100 folders")
		expect(text).toContain("More than 20'000 photos. honeycomb shows the first 20'000")
		expect(text).not.toMatch(ESCAPED)
	})

	it('returns text that Vue renders as it is from t() and n() without options', () => {
		expect(n('honeycomb', '{count} photo', '{count} photos', 27740, { count: "27'740" })).toBe("27'740 photos")
		expect(t('honeycomb', 'Folder {name}', { name: 'A & B' })).toBe('Folder A & B')
	})
})
