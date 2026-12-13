// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImmichCopyActions from '../../../src/components/ImmichCopyActions.vue'
import { fakeCopy, flushed } from '../immich-copy-fixtures.ts'

const UNDECIDED = { flag: 'unflagged', rating: 0, colourLabel: null, keepRaw: false } as const

/** The selection bar's actions over the assets, `inNextcloud` naming those whose copy is in Nextcloud. */
function actions(options: Parameters<typeof fakeCopy>[0], inNextcloud: readonly string[]) {
	const faked = fakeCopy(options)
	const assets = ['p1', 'r', 'x'].map((assetId) => ({ assetId, name: `${assetId}.jpg`, decision: UNDECIDED, inNextcloud: inNextcloud.includes(assetId) }))
	const wrapper = mount(ImmichCopyActions, { props: { copy: faked.copy, connectionId: 'family', assets, albumName: 'Trip' } })
	return { ...faked, wrapper }
}

describe('the selection bar\'s move to Nextcloud', () => {
	// spec: IMMICH-009.18
	it('offers the removal for the In Nextcloud photos of the selection only, through the confirmation', async () => {
		const { copy, wrapper, removals } = actions({}, ['p1', 'x'])

		const [move, remove] = wrapper.findAll('button')
		expect(remove!.text()).toBe('Remove 2 from Immich…')
		await remove!.trigger('click')
		await flushed()
		expect(copy.confirm.count.value).toBe(2)
		copy.confirm.confirm()
		await flushed()
		expect(removals).toEqual([['p1', 'x']])

		await move!.trigger('click')
		await flushed()
		expect(copy.flow.open.value).toBe(true)
		expect(copy.flow.event.value).toBe('Trip')
	})

	// spec: IMMICH-009.16, IMMICH-009.18
	it('offers no removal without an In Nextcloud photo or while the originals are protected', () => {
		expect(actions({}, []).wrapper.findAll('button').map((each) => each.text())).toEqual(['Move to Nextcloud…'])
		expect(actions({ protect: true }, ['p1']).wrapper.findAll('button').map((each) => each.text())).toEqual(['Move to Nextcloud…'])
	})
})
