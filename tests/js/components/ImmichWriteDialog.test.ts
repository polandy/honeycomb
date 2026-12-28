// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ImmichWriteApi } from '../../../src/immich/immich-write.ts'
import type { CheckedAsset, WriteCandidate, WriteResult } from '../../../src/logic/immich-write-plan.ts'
import type { WriteCheck, WriteRequest } from '../../../src/logic/immich-write-run.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImmichWriteDialog from '../../../src/components/ImmichWriteDialog.vue'
import { useImmichWrite } from '../../../src/immich/immich-write.ts'
import { WRITE_BLOCK } from '../../../src/logic/immich-write-plan.ts'
import { logger } from '../../../src/shared/logger.ts'
import { candidate, checked } from '../logic/immich-fixtures.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.restoreAllMocks()
})

const FAMILY = { id: 'family', label: 'Family phones', url: 'http://immich.local', picksAsFavorites: false }
const PENDING = [candidate('r1', { flag: 'rejected' }), candidate('top', { flag: 'rejected' }), candidate('p1', { flag: 'picked' }), candidate('s1', { rating: 4 })]
const CHECKED = [checked('r1'), checked('top', { stackSize: 3 }), checked('p1'), checked('s1')]

/** The dialog over a fake server whose check and write wait until the test answers them. */
async function mountDialog(answered: CheckedAsset[] = CHECKED, pending: WriteCandidate[] = PENDING, canDelete = true, originalsProtected = false) {
	const checks: { answer: (rows: WriteCheck) => void, fail: (error: Error) => void }[] = []
	const writes: { requests: readonly WriteRequest[], answer: (rows: WriteResult[]) => void }[] = []
	const api: ImmichWriteApi = {
		candidates: async () => pending,
		check: () => new Promise((answer, fail) => checks.push({ answer, fail })),
		write: (_id, requests) => new Promise((answer) => writes.push({ requests, answer })),
		imageUrl: (id, assetId, size) => `/${id}/${assetId}/${size}`,
	}
	const write = useImmichWrite(api, () => FAMILY, () => new Map(), undefined, undefined, undefined, () => originalsProtected)
	mount(ImmichWriteDialog, { props: { write }, attachTo: document.body })
	const opening = write.open()
	await flushPromises()
	const answer = async () => {
		checks[0]!.answer({ assets: answered, canDelete })
		await opening
		await flushPromises()
	}
	const text = () => document.body.textContent ?? ''
	const button = (name: string) => [...document.body.querySelectorAll('button')].find((each) => each.textContent?.trim() === name)
	return { write, checks, writes, answer, text, button }
}

describe('ImmichWriteDialog', () => {
	// spec: IMMICH-004.25
	it('is not shown while closed', () => {
		const write = useImmichWrite({ candidates: async () => [], check: async () => ({ assets: [], canDelete: true }), write: async () => [], imageUrl: () => '' }, () => FAMILY, () => new Map())
		mount(ImmichWriteDialog, { props: { write }, attachTo: document.body })

		expect(document.body.textContent).not.toContain('Write to Immich')
	})

	// spec: IMMICH-004.25
	it('checks with the progress per block, then names the counts, the reject choice and the stack with its thumbnail', async () => {
		const { answer, text, button } = await mountDialog()
		expect(text()).toContain('Checking 4 photos with Immich · block 1 of 1')
		expect(document.body.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('4')
		expect(button('Write 0 changes')?.getAttribute('aria-disabled')).toBe('true')

		await answer()

		for (const shown of ['4 photos change.', '2 rejected', '1 picked', '1 rating', 'Immich has no pick; on this connection picks stay in honeycomb.', 'Move to Immich trash', 'Archive', 'Rating “rejected” only', '1 to check before writing', 'Top of a stack of 3.', 'Written in 1 block of up to 100 photos.']) {
			expect(text()).toContain(shown)
		}
		expect(text()).not.toContain('no longer rejected')
		expect(document.body.querySelector('.immich-write-plan__thumbnail')?.getAttribute('src')).toBe('/family/top/thumbnail')
		expect(button('Write 4 changes')?.getAttribute('aria-disabled')).toBeNull()
	})

	// spec: IMMICH-004.28
	it('shows the thumbnails of a small write in a strip under the rejects, the rejects taken back and the picks, none under the ratings', async () => {
		const restored = candidate('b1', {}, { flag: 'rejected', rating: 0, immichRating: null })
		const { answer } = await mountDialog([...CHECKED, checked('b1', { trashed: true })], [...PENDING, restored])
		await answer()

		const strips = [...document.body.querySelectorAll('.immich-write-plan__block')].map((block) => [
			block.querySelector('h3')?.textContent,
			[...block.querySelectorAll('.immich-write-strip img')].map((image) => image.getAttribute('src')),
		])
		expect(strips).toEqual([
			['2 rejected', ['/family/r1/thumbnail', '/family/top/thumbnail']],
			['1 no longer rejected', ['/family/b1/thumbnail']],
			['1 picked', ['/family/p1/thumbnail']],
			['1 rating', []],
			['1 to check before writing', []],
		])
	})

	// spec: IMMICH-004.28, IMMICH-004.6
	it('shows no strip for a write of more than 100', async () => {
		const ids = Array.from({ length: WRITE_BLOCK + 1 }, (_, index) => `r${index}`)
		const { checks, text } = await mountDialog(ids.map((id) => checked(id)), [...ids.map((id) => candidate(id, { flag: 'rejected' })), candidate('p1', { flag: 'picked' })])
		checks[0]!.answer({ assets: ids.slice(0, WRITE_BLOCK).map((id) => checked(id)), canDelete: true })
		await flushPromises()
		checks[1]!.answer({ assets: [...ids.slice(WRITE_BLOCK).map((id) => checked(id)), checked('p1')], canDelete: true })
		await flushPromises()

		expect(text()).toContain(`${WRITE_BLOCK + 2} photos change.`)
		expect(document.body.querySelector('.immich-write-strip')).toBeNull()
	})

	// spec: IMMICH-004.28, IMMICH-004.6
	it('still shows the strip for a write of exactly 100', async () => {
		const ids = Array.from({ length: WRITE_BLOCK }, (_, index) => `r${index}`)
		const { answer } = await mountDialog(ids.map((id) => checked(id)), ids.map((id) => candidate(id, { flag: 'rejected' })))
		await answer()

		expect(document.body.querySelectorAll('.immich-write-strip img')).toHaveLength(WRITE_BLOCK)
	})

	// spec: IMMICH-004.12
	it('disables the trash choice with the missing scope and archives the rejects without asset.delete', async () => {
		const { answer, text } = await mountDialog(CHECKED, PENDING, false)
		await answer()

		const radio = (value: string) => [...document.body.querySelectorAll('input[type="radio"]')].find((input) => input.getAttribute('value') === value) as HTMLInputElement
		expect(radio('trash').getAttribute('aria-disabled')).toBe('true')
		expect(radio('archive').hasAttribute('aria-disabled')).toBe(false)
		expect(radio('archive').checked).toBe(true)
		expect(text()).toContain('Your API key lacks asset.delete')
		expect(text()).toContain('They leave the Immich timeline')
	})

	// spec: IMMICH-004.43
	it('offers no trash and archives the rejects while originals are protected, saying they stay in Immich', async () => {
		const { answer, text } = await mountDialog(CHECKED, PENDING, true, true)
		await answer()

		const values = [...document.body.querySelectorAll('input[type="radio"]')].map((input) => input.getAttribute('value'))
		expect(values).not.toContain('trash')
		expect(values).toContain('archive')
		expect(text()).not.toContain('Move to Immich trash')
		expect(text()).toContain('Deleting is turned off by the administrator, so rejected photos stay in Immich and never go to its trash.')
		expect(text()).not.toContain('Your API key lacks')
		expect(text()).toContain('They leave the Immich timeline')
	})

	// spec: IMMICH-004.1
	it('offers the trash, chosen, with a key that holds asset.delete', async () => {
		const { answer, text } = await mountDialog()
		await answer()

		const trash = [...document.body.querySelectorAll('input[type="radio"]')].find((input) => input.getAttribute('value') === 'trash') as HTMLInputElement
		expect(trash.getAttribute('aria-disabled')).toBeNull()
		expect(trash.checked).toBe(true)
		expect(text()).not.toContain('Your API key lacks')
	})

	// spec: IMMICH-004.25, IMMICH-004.3
	it('plans the write again on a reject choice', async () => {
		const { answer, text } = await mountDialog()
		await answer()

		const archive = [...document.body.querySelectorAll('input[type="radio"]')].find((input) => input.getAttribute('value') === 'archive') as HTMLInputElement
		archive.click()
		await flushPromises()

		expect(text()).toContain('They leave the Immich timeline')
	})

	// spec: IMMICH-004.25, IMMICH-004.7, IMMICH-004.8
	it('offers the choices of a rating changed in Immich and of a shared album, and plans again on each', async () => {
		const { write, answer, text } = await mountDialog([checked('r1', { sharedAlbum: { name: 'Family', others: 2 } }), checked('s1', { rating: 2, updatedAt: '2026-12-01T00:00:00.000Z' })], [candidate('r1', { flag: 'rejected' }), candidate('s1', { rating: 4 })])
		await answer()
		expect(text()).toContain('2 to check before writing')
		const radio = (value: string) => [...document.body.querySelectorAll('input[type="radio"]')].find((input) => input.getAttribute('value') === value) as HTMLInputElement

		radio('skip').click()
		radio('immich').click()
		await flushPromises()

		expect(write.sharedChoices.value).toEqual(new Map([['r1', 'skip']]))
		expect(write.ratingChoices.value).toEqual(new Map([['s1', 'immich']]))
		expect(text()).toContain('1 photo changes.')
	})

	// spec: IMMICH-004.25, IMMICH-004.13
	it('says that Immich does not answer and keeps the write disabled', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { checks, text, button } = await mountDialog()
		checks[0]!.fail(new Error('unreachable'))
		await flushPromises()

		expect(text()).toContain('Immich does not answer at the moment.')
		expect(button('Write 0 changes')?.getAttribute('aria-disabled')).toBe('true')
		button('Cancel')!.click()
		await flushPromises()
		expect(document.body.textContent).not.toContain('Immich does not answer')
	})

	// spec: IMMICH-004.26
	it('writes with the progress per block, locked, then shows the result and the failed with their thumbnails', async () => {
		const { writes, answer, text, button } = await mountDialog()
		await answer()

		button('Write 4 changes')!.click()
		await flushPromises()
		expect(text()).toContain('Writing block 1 of 1 · 0 of 4 photos')
		expect(button('Cancel')?.getAttribute('aria-disabled')).toBe('true')
		writes[0]!.answer(writes[0]!.requests.map(({ assetId }) => ({ assetId, state: assetId === 'p1' ? 'failed' : 'written' })))
		await flushPromises()

		expect(text()).toContain('Written: 3 · Failed: 1')
		expect(text()).toContain('Immich refused this change.')
		expect(document.body.querySelector('.immich-write__thumbnail')?.getAttribute('src')).toBe('/family/p1/thumbnail')
		button('Close')!.click()
		await flushPromises()
		expect(document.body.textContent).not.toContain('Written:')
	})

	// spec: IMMICH-004.31
	it('names why each asset failed beside its thumbnail', async () => {
		const { writes, answer, button } = await mountDialog()
		await answer()

		button('Write 4 changes')!.click()
		await flushPromises()
		writes[0]!.answer([
			{ assetId: 'r1', state: 'failed', error: 'scope' },
			{ assetId: 'r2', state: 'failed', error: 'unknown-asset' },
			{ assetId: 'p1', state: 'failed', error: 'unreachable' },
			{ assetId: 's1', state: 'written' },
		])
		await flushPromises()

		const rows = [...document.body.querySelectorAll('.immich-write__failed li')]
		expect(rows.map((row) => [row.querySelector('img')?.getAttribute('src'), row.textContent?.trim()])).toEqual([
			['/family/r1/thumbnail', 'Your API key lacks the scope for this change. It keeps its decision in honeycomb and is offered again next time.'],
			['/family/r2/thumbnail', 'Immich no longer holds this photo. Its decision stays in honeycomb.'],
			['/family/p1/thumbnail', 'Immich did not answer. It keeps its decision in honeycomb and is offered again next time.'],
		])
	})

	// spec: IMMICH-004.26, IMMICH-004.6
	it('names more than 100 failed by their number only, without a thumbnail each', async () => {
		const ids = Array.from({ length: WRITE_BLOCK + 1 }, (_, index) => `r${index}`)
		const { checks, writes, text, button } = await mountDialog(ids.map((id) => checked(id)), ids.map((id) => candidate(id, { flag: 'rejected' })))
		for (let block = 0; block < checks.length; block++) {
			checks[block]!.answer({ assets: ids.slice(block * WRITE_BLOCK, (block + 1) * WRITE_BLOCK).map((id) => checked(id)), canDelete: true })
			await flushPromises()
		}

		button(`Write ${ids.length} changes`)!.click()
		await flushPromises()
		for (let block = 0; block < writes.length; block++) {
			writes[block]!.answer(writes[block]!.requests.map(({ assetId }) => ({ assetId, state: 'failed' })))
			await flushPromises()
		}

		expect(text()).toContain(`Written: 0 · Failed: ${ids.length}`)
		expect(document.body.querySelector('.immich-write__thumbnail')).toBeNull()
	})

	// spec: IMMICH-004.26, IMMICH-004.8
	it('names the skipped, as the user chose', async () => {
		const { write, writes, answer, text, button } = await mountDialog([checked('r1', { sharedAlbum: { name: 'Family', others: 2 } }), checked('s1')], [candidate('r1', { flag: 'rejected' }), candidate('s1', { rating: 4 })])
		await answer()
		write.chooseShared('r1', 'skip')
		await flushPromises()

		button('Write 1 change')!.click()
		await flushPromises()
		writes[0]!.answer([{ assetId: 's1', state: 'written' }])
		await flushPromises()

		expect(text()).toContain('Written: 1')
		expect(text()).not.toContain('Failed')
		expect(text()).toContain('Skipped, as you chose: 1')
	})
})
