import type { Component } from 'vue'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DuplicateCopy, DuplicateGroup } from '../../../src/logic/duplicates.ts'
import type { NamedPicture } from '../../../src/logic/move-candidates.ts'
import type { XmpCacheRow } from '../../../src/logic/xmp-cache.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import DuplicateCopyCard from '../../../src/components/DuplicateCopyCard.vue'
import DuplicateGroupRow from '../../../src/components/DuplicateGroupRow.vue'
import NewNameRow from '../../../src/components/NewNameRow.vue'
import PictureThumbs from '../../../src/components/PictureThumbs.vue'
import RawsReviewStep from '../../../src/components/RawsReviewStep.vue'
import RejectsReviewStep from '../../../src/components/RejectsReviewStep.vue'
import SeriesCompareCard from '../../../src/components/SeriesCompareCard.vue'
import EditedThumb from '../../../src/edit/EditedThumb.vue'
import PairCard from '../../../src/selection-folders/components/PairCard.vue'
import { XMP_LOOKUP } from '../../../src/edit/thumb-edits.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { classify } from '../../../src/selection-folders/copy-class.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, fakeEditContext, photo, writeOf } from '../edit/edit-fakes.ts'
import { mountWithEdit, withFrames } from '../edit/mount-edit.ts'
import { copyFacts, member } from '../selection-folders/selection-folders-fixtures.ts'
import { urlFor } from './tile-loads.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})

const BRIGHT_TEXT = JSON.stringify({ 'crs:Exposure2012': '+1.00' })
const rowOf = (fileId: number): XmpCacheRow => ({ fileId, kind: 'sidecar', etag: 'e', reader: 4, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit: BRIGHT_TEXT, tags: null })

const COPY = { lead: 1, folder: 'Trip', files: [{ fileId: 1, name: 'IMG_1.JPG', size: 1, etag: 'a', role: 'rendered' }, { fileId: 101, name: 'IMG_1.JPG.xmp', size: 1, etag: 'b', role: 'sidecar' }], width: 600, height: 400, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: null, colourLabel: null, tags: [], locked: false, kept: null } satisfies Partial<Record<keyof DuplicateCopy, unknown>> as DuplicateCopy
const GROUP = { id: 'g', tier: 'exact', status: 'clear', reason: null, rule: null, copies: [COPY], keeper: 0, savedBytes: null } satisfies DuplicateGroup
const file = (fileId: number, name: string) => ({ fileId, name, size: 1, etag: 'a' })
const rejects = { choice: shallowRef({ chosen: [{ fileId: 9, path: '/P', pictures: [{ members: [file(1, 'IMG_1.JPG')], sidecars: [file(101, 'IMG_1.JPG.xmp')] }] }] }), rescued: shallowRef(new Set()), saving: shallowRef(false) }
const raws = { reviewed: shallowRef({ fileId: 9, path: '/P', pictures: [{ raw: file(2, 'IMG_1.CR3'), rendered: file(1, 'IMG_1.JPG'), sidecars: [file(101, 'IMG_1.JPG.xmp')], keepRaw: false, flag: 'unflagged' }] }), toggled: shallowRef(new Map()), busy: shallowRef(false) }
const named = { picture: photo(1), candidate: { files: [], rendered: [] }, folder: '', name: [], path: [], numberFallback: false } as NamedPicture
const verdict = classify(copyFacts({ sidecars: [{ fileId: 101, etag: 'b' }], originals: [] }))

interface View {
	readonly name: string
	readonly component: Component
	readonly props: Record<string, unknown>
	/** Whether it reads the XMP cache itself, else the edits of the open folder. */
	readonly isCached: boolean
}

const VIEWS: readonly View[] = [
	{ name: 'the cull\'s thumbnails', component: PictureThumbs, props: { pictures: [photo(1)], action: 'Rescue', tone: 'error', imageUrl: urlFor }, isCached: false },
	{ name: 'a move\'s new name', component: NewNameRow, props: { named, planned: null, folderSet: { paths: ['/P'] }, imageUrl: urlFor }, isCached: false },
	{ name: 'a series card', component: SeriesCompareCard, props: { picture: photo(1), index: 0, active: false, decision: UNDECIDED, imageUrl: urlFor, photoWidth: null }, isCached: false },
	{ name: 'a duplicate row', component: DuplicateGroupRow, props: { group: GROUP, imageUrl: () => '/dup' }, isCached: true },
	{ name: 'a duplicate copy', component: DuplicateCopyCard, props: { copy: COPY, index: 0, total: 2, verdict: 'keep', suggested: false, why: '', previewUrl: () => '/dup' }, isCached: true },
	{ name: 'the rejects review', component: RejectsReviewStep, props: { flow: rejects }, isCached: true },
	{ name: 'the RAWs review', component: RawsReviewStep, props: { flow: raws }, isCached: true },
	{ name: 'a pair of the selection folders', component: PairCard, props: { verdict }, isCached: true },
]

interface Case {
	readonly edited?: boolean
	readonly render?: () => Promise<Blob>
	readonly lookup?: () => Promise<XmpCacheRow[]>
}

async function mounted(view: View, { edited = true, render, lookup }: Case = {}) {
	const stated = new Map(edited && !view.isCached ? [[1, writeOf(exposed(1))]] : [])
	const { context, calls } = fakeEditContext({ stated, ...(render === undefined ? {} : { thumbs: { render } }) })
	const asked = vi.fn(lookup ?? (async () => (edited ? [rowOf(101)] : [])))
	const { wrapper } = mountWithEdit(view.component, view.props, { context, provide: { [XMP_LOOKUP as symbol]: asked } })
	await flushPromises()
	return { wrapper, calls, asked }
}

const marks = (wrapper: Awaited<ReturnType<typeof mounted>>['wrapper']) => wrapper.findAll('.edited-mark').length
const keys = (wrapper: Awaited<ReturnType<typeof mounted>>['wrapper']) => wrapper.findAll('[data-edit-key]').length

describe.each(VIEWS)('$name of an edited photo', (view) => {
	// spec: EDIT-007.9
	it('is the plain picture without an edit: no mark and no render', async () => {
		const { wrapper, calls } = await mounted(view, { edited: false })

		expect([keys(wrapper), marks(wrapper), calls.thumbs, calls.fetched]).toEqual([0, 0, [], []])
		expect(wrapper.find('img').exists()).toBe(true)
	})

	// spec: EDIT-007.2, EDIT-007.3
	it('shows the edit and the mark', async () => {
		const { wrapper, calls } = await mounted(view)

		expect([keys(wrapper), marks(wrapper), calls.thumbs]).toEqual([1, 1, [1]])
		expect(wrapper.getComponent(EditedThumb).props('edit')!.settings!.values.exposure).toBe(1)
		expect(wrapper.get('[data-edit-key] img').attributes('src')).toBe('blob:1')
	})

	// spec: EDIT-007.10
	it('never shows the unedited picture while the render runs', async () => {
		const running = deferred<Blob>()
		const { wrapper } = await mounted(view, { render: () => running.promise })

		expect(wrapper.find('.edited-thumb').exists()).toBe(true)
		expect(wrapper.find('.edited-thumb img').exists()).toBe(false)
	})

	// spec: EDIT-007.11
	it('keeps the mark on the unedited preview where this browser cannot draw', async () => {
		const { wrapper } = await mounted(view, { render: () => Promise.reject(new Error('no WebGL2')) })

		expect(marks(wrapper)).toBe(1)
		expect(wrapper.get('[data-edit-key] img').attributes('src')).not.toContain('blob:')
	})
})

describe.each(VIEWS.filter(({ isCached }) => isCached))('$name when the edits cannot be read', (view) => {
	// spec: EDIT-007.2
	it('shows the plain picture without a message', async () => {
		const { wrapper, calls } = await mounted(view, { lookup: () => Promise.reject(new Error('offline')) })

		expect([keys(wrapper), marks(wrapper), calls.thumbs]).toEqual([0, 0, []])
		expect(wrapper.find('img').exists()).toBe(true)
		expect(calls.notShown).toEqual([])
	})
})

describe('the names of buttons that hold a thumbnail', () => {
	// spec: EDIT-007.3
	it.each([['rejects', RejectsReviewStep, { flow: rejects }, '.rejects-review__picture'], ['RAWs', RawsReviewStep, { flow: raws }, '.raws-review__picture']] as const)('end in ", edited" in the %s review', async (_name, component, props, selector) => {
		const { wrapper } = await mounted({ name: _name, component, props, isCached: true })

		expect(wrapper.get(selector).attributes('aria-label')).toMatch(/, edited$/)
	})

	// spec: EDIT-007.3
	it.each([['a series card', SeriesCompareCard, { picture: photo(1), index: 0, active: false, decision: UNDECIDED, imageUrl: urlFor, photoWidth: null }, '.series-compare__photo'], ['the cull\'s thumbnails', PictureThumbs, { pictures: [photo(1)], action: 'Rescue', tone: 'error', imageUrl: urlFor }, '.picture-thumbs__tile']] as const)('end in ", edited" for %s, and not without an edit', async (_name, component, props, selector) => {
		const view = { name: _name, component, props, isCached: false }
		const { wrapper } = await mounted(view)
		const plain = await mounted(view, { edited: false })

		const nameOf = (mount: typeof wrapper) => mount.get(selector).attributes('aria-label') ?? mount.get(selector).text()
		expect(nameOf(wrapper)).toMatch(/IMG_1.*, edited$/)
		expect(nameOf(plain.wrapper)).not.toContain('edited')
	})

	// spec: EDIT-007.2
	it('a pair card shows the original\'s edit from its own sidecars', async () => {
		const facts = copyFacts({ sidecars: [], originals: [{ members: [member(10, '/Photos/01-city-a/IMG_3107.jpg', 'same')], sidecars: [{ fileId: 110 }] }] })
		const view: View = { name: 'pair', component: PairCard, props: { verdict: classify(facts) }, isCached: true }
		const { wrapper, asked } = await mounted(view, { lookup: async () => [rowOf(110)] })

		expect(asked.mock.calls).toEqual([[[110]]])
		expect([keys(wrapper), marks(wrapper)]).toEqual([1, 1])
	})
})
