// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { PasteResult } from '../../../src/edit/paste-edit.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clipOf } from '../../../src/edit/edit-clipboard.ts'
import { pasteEdit } from '../../../src/edit/paste-edit.ts'
import { takeBack } from '../../../src/edit/take-back.ts'
import { logger } from '../../../src/shared/logger.ts'
import { exposed, pairOf, photo, writeOf } from './edit-fakes.ts'
import { bytesOf, server } from './sidecar-server.ts'

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

const LONE = photo(1)
const PAIR = pairOf(1)
const JPG = 101
const CR3 = 102
const CLIP = clipOf(writeOf(exposed(1)), 'IMG_9', new Set(['exposure']))
const SHADOWS = { 'crs:Shadows2012': '+40' }

const paste = (at: ReturnType<typeof server>, picture = LONE, tried: PasteResult['tried'] = []) => pasteEdit([picture], CLIP, { context: at.context, mayWrite: () => true, tried })

/** What the sidecar holds of the exposure and the shadows. */
const look = (at: ReturnType<typeof server>, fileId: number) => [at.property(fileId, 'crs:Exposure2012'), at.property(fileId, 'crs:Shadows2012')]

describe('pasteEdit against the server', () => {
	// spec: EDIT-006.8
	it('keeps a setting saved elsewhere since this page saved the photo', async () => {
		const at = server([JPG])
		await at.sync.writeEdit([LONE], () => writeOf(exposed(0.5)))
		at.put(JPG, bytesOf('+0.50', SHADOWS))

		const { written, failed } = await paste(at)

		expect(failed).toEqual([])
		expect(written).toMatchObject([{ before: { settings: { values: { exposure: 0.5, shadows: 40 } } } }])
		expect(look(at, JPG)).toEqual(['+1.00', '+40'])
	})

	// spec: EDIT-006.8
	it('reads again when the save answers changed, and keeps the setting saved in between', async () => {
		const at = server([JPG])
		at.beforeNextSave(() => at.put(JPG, bytesOf('0.00', SHADOWS)))

		const { written, failed } = await paste(at)

		expect(failed).toEqual([])
		expect(written).toHaveLength(1)
		expect(at.saves).toHaveLength(2)
		expect(look(at, JPG)).toEqual(['+1.00', '+40'])
	})

	// spec: EDIT-006.8
	it('takes the settings of the sidecar of a pair that changed under the write into both', async () => {
		const at = server([JPG, CR3])
		at.beforeNextSave(() => at.put(CR3, bytesOf('0.00', SHADOWS)))

		const { written, failed } = await paste(at, PAIR)

		expect(failed).toEqual([])
		expect(written).toHaveLength(1)
		expect([look(at, JPG), look(at, CR3)]).toEqual([['+1.00', '+40'], ['+1.00', '+40']])
	})

	// spec: EDIT-006.12
	it('counts a photo as failed that changes again under the second save, and leaves its settings', async () => {
		const at = server([JPG])
		let shadows = 40
		at.hooks.beforeSave = () => at.put(JPG, bytesOf('0.00', { 'crs:Shadows2012': `+${++shadows}` }))

		const { written, failed, tried } = await paste(at)

		expect(written).toEqual([])
		expect(failed).toEqual([{ picture: LONE, path: '/P/IMG_1.JPG.xmp', reason: 'changed' }])
		expect(tried.map(({ reached }) => reached)).toEqual([false])
		expect(at.saves).toHaveLength(2)
		expect(look(at, JPG)).toEqual(['0.00', '+42'])
	})

	// spec: EDIT-006.12
	it('can still take back the sidecar the first save reached when the photo cannot be read again', async () => {
		const at = server([JPG, CR3])
		at.beforeNextSave(() => {
			at.put(CR3, bytesOf('0.00', SHADOWS))
			at.hooks.unreachable = true
		})

		const { failed, tried } = await paste(at, PAIR)

		expect(failed.map(({ reason }) => reason)).toEqual(['unreachable'])
		expect(tried.map(({ reached }) => reached)).toEqual([true])
		expect([look(at, JPG), look(at, CR3)]).toEqual([['+1.00', undefined], ['0.00', '+40']])
	})

	// spec: EDIT-006.12
	it('can still take back the sidecar the first save reached when no later save lands', async () => {
		const at = server([JPG, CR3])
		at.beforeNextSave(() => {
			at.put(CR3, bytesOf('0.00', SHADOWS))
			at.hooks.beforeSave = () => {
				at.put(JPG, bytesOf('+1.00', { 'xmp:Rating': '4' }))
				at.put(CR3, bytesOf('0.00', { 'crs:Shadows2012': '+50' }))
			}
		})

		const { failed, tried } = await paste(at, PAIR)

		expect(failed.map(({ reason }) => reason)).toEqual(['changed', 'changed'])
		expect(tried).toMatchObject([{ reached: true, before: { settings: { values: { shadows: 0 } } }, after: { settings: { values: { exposure: 1, shadows: 0 } } } }])
	})

	// spec: EDIT-006.8
	it('writes nothing where the server cannot be read', async () => {
		const at = server([JPG])
		await at.sync.writeEdit([LONE], () => writeOf(exposed(0.5)))
		at.saves.length = 0
		at.hooks.unreachable = true

		const { failed } = await paste(at)

		expect(failed.map(({ reason }) => reason)).toEqual(['unreachable'])
		expect(at.saves).toEqual([])
	})

	// spec: EDIT-006.12
	it('is taken back to the settings saved elsewhere before it', async () => {
		const at = server([JPG])
		await at.sync.writeEdit([LONE], () => writeOf(exposed(0.5)))
		at.put(JPG, bytesOf('+0.50', SHADOWS))
		const { written } = await paste(at)

		const { taken } = await takeBack(written, { context: at.context, onAnswer: () => undefined, isStopped: () => false })

		expect(taken).toHaveLength(1)
		expect(look(at, JPG)).toEqual(['+0.50', '+40'])
	})

	// spec: EDIT-006.12
	it('gives each sidecar of a pair its own bytes back after a paste that needed a second write', async () => {
		const at = server([JPG, CR3])
		const jpg = at.text(JPG)
		at.beforeNextSave(() => at.put(CR3, bytesOf('0.00', SHADOWS)))
		const { written } = await paste(at, PAIR)
		expect([look(at, JPG), look(at, CR3)]).toEqual([['+1.00', '+40'], ['+1.00', '+40']])

		const { taken } = await takeBack(written, { context: at.context, onAnswer: () => undefined, isStopped: () => false })

		expect(taken).toHaveLength(1)
		expect([at.text(JPG), at.text(CR3)]).toEqual([jpg, new TextDecoder().decode(bytesOf('0.00', SHADOWS))])
	})

	// spec: EDIT-006.12
	it('gives each sidecar its own bytes back when a failed paste is tried again and changes under the write', async () => {
		const at = server([JPG, CR3])
		const jpg = at.text(JPG)
		at.locked.add(CR3)
		const { tried } = await paste(at, PAIR)
		at.locked.clear()
		at.beforeNextSave(() => at.put(CR3, bytesOf('0.00', SHADOWS)))
		const { written } = await paste(at, PAIR, tried)
		expect(written).toHaveLength(1)

		await takeBack(written, { context: at.context, onAnswer: () => undefined, isStopped: () => false })

		expect([at.text(JPG), at.text(CR3)]).toEqual([jpg, new TextDecoder().decode(bytesOf('0.00', SHADOWS))])
	})
})
