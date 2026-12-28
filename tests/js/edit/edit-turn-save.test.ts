// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditContext } from '../../../src/edit/edit-context.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { SidecarSaveItem } from '../../../src/logic/sidecar-sync.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'
import type { Rotation } from '../../../src/sidecars/rotation-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { provideEditContext } from '../../../src/edit/edit-context.ts'
import { turn } from '../../../src/logic/edit/geometry.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { displayTurn } from '../../../src/logic/orientation.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { editStep } from '../../../src/logic/undo.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { logger } from '../../../src/shared/logger.ts'
import { useAppRotation } from '../../../src/sidecars/rotation-flow.ts'
import { useSidecarSync } from '../../../src/sidecars/sidecar-sync-run.ts'
import { CANONICAL_TIME, packetOf, textOf } from '../logic/xmp/xmp-builders.ts'
import { pairOf, writeOf } from './edit-fakes.ts'

const PAIR = pairOf(1)
const CROP = { cx: 0, cy: 0, w: 300, h: 200, angle: 0 }
const cropped = (crop: EditSettings['crop']): EditSettings => ({ values: {}, grayscale: false, crop })
const BEFORE: EditWrite = writeOf(null)
const AFTER: EditWrite = writeOf(cropped(turn(CROP, 'right')), 6)
const RATED = serializeXmp(packetOf({ 'xmp:Rating': '3' }), CANONICAL_TIME)
const stated = (item: SidecarSaveItem) => ['tiff:Orientation', 'crs:HasCrop', 'crs:CropLeft', 'crs:CropTop', 'crs:CropRight', 'crs:CropBottom'].map((name) => textOf(readXmp(item.bytes), name as `${string}:${string}`))

/** The editing and the rotation of the app over one sidecar sync, whose saves are recorded; `refuses` lets the server refuse each. */
function app({ refuses = false } = {}) {
	const saves: SidecarSaveItem[][] = []
	let rotation: Rotation | undefined
	let context: EditContext | undefined
	mount(defineComponent({ setup() {
		const sync = useSidecarSync({
			lookupXmpCache: async () => [],
			saveXmpCache: async () => undefined,
			lookupSidecars: async (fileIds) => fileIds.map((fileId) => ({ result: 'read', bytes: RATED, etag: `e${fileId}`, size: RATED.length, mtime: 1 })),
			lookupEmbeddedXmp: async (fileIds) => fileIds.map(() => ({ result: 'none' })),
			saveSidecars: async (items) => {
				saves.push([...items])
				return items.map((item) => {
					const fileId = 'fileId' in item ? item.fileId : 0
					return refuses ? { result: 'locked' } : { result: 'saved', fileId, etag: `s${fileId}`, size: 1, mtime: 2 }
				})
			},
		}, () => CANONICAL_TIME, () => undefined)
		rotation = useAppRotation(sync)
		context = provideEditContext({
			sync,
			toast: { show: () => () => undefined, showError: () => () => undefined },
			imageUrl: (fileId, size) => `/${fileId}/${size}`,
			turnOf: rotation.turnOf,
			setOrientation: rotation.set,
			loads: createLoadQueue(async () => undefined, 1),
			flushWrites: async () => undefined,
			viewState: { loadViewState: async () => ({}), saveViewState: async () => undefined },
			listFolders: async () => [],
			pairing: () => DEFAULT_PAIRING_SETTINGS,
			listEntries: async () => ({ entries: [] }) as never,
			reloadFolder: () => undefined,
			jobs: { register: () => undefined },
		})
		return () => null
	} }))
	return { context: context!, rotation: rotation!, saves }
}

beforeEach(() => {
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

describe('saving a turn with a crop', () => {
	// spec: EDIT-001.12, EDIT-005.5
	it('writes both in one save per sidecar, the crop unchanged by the turn', async () => {
		const { context, rotation, saves } = app()

		const writing = context.write([{ picture: PAIR, edit: AFTER, orientation: 6 }])
		expect(rotation.turnOf(PAIR)).toEqual(displayTurn(6, 1))
		expect((await writing).failed).toEqual([])

		expect(saves).toHaveLength(1)
		expect(saves[0]!.map(stated)).toEqual([
			['6', 'True', '0.25', '0.25', '0.75', '0.75'],
			['6', 'True', '0.25', '0.25', '0.75', '0.75'],
		])
		expect(rotation.turnOf(PAIR)).toEqual(displayTurn(6, 1))
	})

	// spec: EDIT-001.12, LOUPE-004.4
	it('shows the photo as before when the only sidecars were refused', async () => {
		const { context, rotation } = app({ refuses: true })

		const { failed } = await context.write([{ picture: PAIR, edit: AFTER, orientation: 6 }])

		expect(failed.map(({ reason }) => reason)).toEqual(['locked', 'locked'])
		expect(rotation.turnOf(PAIR)).toEqual({ css: '', swapsAxes: false })
	})

	// spec: EDIT-004.13
	it('is undone and redone as one step, the turn with the crop', async () => {
		const { context, rotation, saves } = app()
		const { traces } = await context.write([{ picture: PAIR, edit: AFTER, orientation: 6 }])
		const step = editStep([{ picture: PAIR, before: BEFORE, after: AFTER, traces: traces.get(PAIR)! }])

		context.effect(step, true)
		await flushPromises()
		expect(rotation.turnOf(PAIR)).toEqual({ css: '', swapsAxes: false })
		context.effect(step, false)
		await flushPromises()

		expect(rotation.turnOf(PAIR)).toEqual(displayTurn(6, 1))
		expect(saves.slice(1).map((items) => stated(items[0]!))).toEqual([
			[undefined, undefined, undefined, undefined, undefined, undefined],
			['6', 'True', '0.25', '0.25', '0.75', '0.75'],
		])
	})

	// spec: LOUPE-004.4
	it('leaves a later turn of the loupe alone when an edit without a turn is undone', async () => {
		const { context, rotation } = app()
		const plain = writeOf(cropped(CROP))
		const { traces } = await context.write([{ picture: PAIR, edit: plain }])
		await rotation.rotate(PAIR, 'right')

		context.effect(editStep([{ picture: PAIR, before: BEFORE, after: plain, traces: traces.get(PAIR)! }]), true)
		await flushPromises()

		expect(rotation.turnOf(PAIR)).toEqual(displayTurn(6, 1))
	})
})
