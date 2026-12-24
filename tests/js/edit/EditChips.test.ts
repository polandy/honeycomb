// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditContext } from '../../../src/edit/edit-context.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import EditChips from '../../../src/edit/EditChips.vue'
import SavedLines from '../../../src/edit/SavedLines.vue'
import { UNREACHABLE } from '../../../src/logic/sidecar-sync.ts'
import { logger } from '../../../src/shared/logger.ts'
import { exposed, fakeEditContext, photo, writeOf } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

withFrames()

const NOTE = 'Some settings from another program are not shown here.'
const HIDDEN = 'Other programs may show this photo without the edit.'
const CURVE = ['crs:ToneCurvePV2012']

interface Picture { settings?: EditSettings, foreign?: readonly string[], unreadable?: boolean }

/** The chips of one photo over a sidecar that states the settings and the foreign ones. */
async function mountChips({ settings, foreign = [], unreadable = false }: Picture, place: { edit?: true, lines?: true, saved?: true } = {}) {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	const { context, calls } = fakeEditContext({ read: async (): Promise<Awaited<ReturnType<EditContext['read']>>> => {
		if (unreadable) {
			return { failed: UNREACHABLE }
		}
		return { edit: writeOf(settings ?? null), foreign }
	} })
	const picture = photo(1)
	const mounted = mountWithEdit(EditChips, { picture, ...place }, { context })
	await flushPromises()
	return { ...mounted, context, calls, picture }
}

const names = (wrapper: Awaited<ReturnType<typeof mountChips>>['wrapper']) => wrapper.findAll('.edit-chip').map((chip) => chip.text())

const CHIP_CASES: [string, Picture, string[]][] = [
	['nothing', {}, []],
	['an edit', { settings: exposed(1) }, ['Edited']],
	['foreign settings', { foreign: CURVE }, ['Edited elsewhere']],
	['both', { settings: exposed(1), foreign: CURVE }, ['Edited', 'Edited elsewhere']],
	['a sidecar that cannot be read', { unreadable: true }, []],
]

const LINE_CASES: [string, Picture, string[]][] = [
	['nothing', {}, []],
	['an edit', { settings: exposed(1) }, [HIDDEN]],
	['foreign settings', { foreign: CURVE }, [NOTE]],
	['both', { settings: exposed(1), foreign: CURVE }, [HIDDEN, NOTE]],
]

describe('EditChips', () => {
	// spec: EDIT-004.19, EDIT-004.20
	it.each(CHIP_CASES)('shows for %s the chips %s', async (_case, picture, chips) => {
		const { wrapper, calls } = await mountChips(picture)

		expect(calls.reads).toEqual(['IMG_1'])
		expect(names(wrapper)).toEqual(chips)
	})

	// spec: EDIT-004.19
	it('gives the elsewhere chip the note as a tooltip that focus and a tap open, and leaves Edited out of the tab order', async () => {
		const { wrapper } = await mountChips({ settings: exposed(1), foreign: CURVE })
		const [edited, elsewhere] = wrapper.findAll('.edit-chip')

		expect(edited!.attributes('tabindex')).toBeUndefined()
		expect(elsewhere!.attributes()).toMatchObject({ tabindex: '0', 'data-tip': NOTE, 'data-tip-tap': '', 'data-tip-focus': '' })
		expect(wrapper.findAll('button')).toHaveLength(0)
	})

	it('shows only the elsewhere chip in Edit', async () => {
		expect(names((await mountChips({ settings: exposed(1), foreign: CURVE }, { edit: true })).wrapper)).toEqual(['Edited elsewhere'])
	})

	// spec: EDIT-004.19
	it('keeps the elsewhere chip and drops Edited once the edit is reset', async () => {
		const { wrapper, context, picture } = await mountChips({ settings: exposed(1), foreign: CURVE })

		context.edits.keep(picture, writeOf(null))
		await flushPromises()

		expect(names(wrapper)).toEqual(['Edited elsewhere'])
	})

	// spec: EDIT-004.19, EDIT-004.20
	it.each(LINE_CASES)('says in the info sheet for %s %s', async (_case, picture, lines) => {
		const { wrapper } = await mountChips(picture, { lines: true })

		expect(wrapper.findAll('p').map((line) => line.text())).toEqual(lines)
	})

	it('lists in What is saved the foreign properties as the file names them, below "Kept as they are"', async () => {
		const { wrapper } = await mountChips({ foreign: ['crs:ToneCurvePV2012', 'crs:Look'] }, { saved: true })

		expect(wrapper.get('h3').text()).toBe('Kept as they are')
		expect(wrapper.findAll('li').map((line) => line.text())).toEqual(['crs:ToneCurvePV2012', 'crs:Look'])
		expect(wrapper.get('p').text()).toBe(NOTE)
	})

	it('puts the foreign settings into the What is saved dialog', async () => {
		const { context } = fakeEditContext({ read: async () => ({ edit: writeOf(null), foreign: CURVE }) })
		const picture = photo(1)
		const { wrapper } = mountWithEdit(SavedLines, { picture, edit: writeOf(null), orientation: null, container: 'body' }, { context })
		await flushPromises()

		expect(wrapper.text()).toContain('Kept as they are')
		expect(wrapper.text()).toContain('crs:ToneCurvePV2012')
	})
})
