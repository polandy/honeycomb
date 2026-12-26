// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { EditStep } from '../../../src/logic/undo.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, shallowRef } from 'vue'
import { createEditPainter } from '../../../src/edit/edit-painter.ts'
import { useEditSession } from '../../../src/edit/use-edit-session.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { auto } from '../../../src/logic/edit/auto.ts'
import { logger } from '../../../src/shared/logger.ts'
import { DARK_STATS, deferred, exposed, failureOf, fakeEditContext, NO_CHANGE, pairOf, photo, sourceNamed } from './edit-fakes.ts'
import { fakeWebGl } from './fake-webgl.ts'

type Options = Parameters<typeof fakeEditContext>[0]

const scopes: { stop: () => void }[] = []

/** A session on the first of the pictures that steps through them; `said` holds the messages that still show. */
function start(pictures: readonly Picture<ListingEntry>[], options: Options = {}) {
	const { context, calls } = fakeEditContext(options)
	const at = shallowRef(0)
	const said: { text: string, kind: 'toast' | 'error', undo?: () => void }[] = []
	const say = (kind: 'toast' | 'error') => (text: string, undo?: () => void) => {
		const message = { text, kind, ...(undo === undefined ? {} : { undo }) }
		said.push(message)
		return () => {
			const index = said.indexOf(message)
			if (index >= 0) {
				said.splice(index, 1)
			}
		}
	}
	const saved: { step: EditStep, stepped: boolean }[] = []
	const scope = effectScope()
	scopes.push(scope)
	const edit = scope.run(() => useEditSession({
		context,
		picture: () => pictures[at.value]!,
		next: (direction) => pictures[at.value + direction] === undefined ? null : () => (at.value += direction),
		saved: (step, stepped) => saved.push({ step, stepped }),
		say: say('toast'),
		sayError: say('error'),
	}))!
	const settings = (): EditSettings => edit.session.settings.value
	return { edit, at, said, saved, calls, context, settings, scope }
}

beforeEach(() => {
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
	scopes.splice(0).forEach((scope) => scope.stop())
	vi.restoreAllMocks()
})

describe('opening', () => {
	// spec: EDIT-004.1
	it('is loading at once and has the saved edit as soon as the photo is there', async () => {
		const { edit, settings } = start([photo(1)], { stored: new Map([[1, exposed(0.5)]]) })
		expect([edit.state.value, edit.settled.value, edit.source.value]).toEqual(['loading', false, null])

		await flushPromises()

		expect([edit.state.value, edit.settled.value]).toEqual(['ready', true])
		expect(settings()).toEqual(exposed(0.5))
		expect(edit.session.dirty.value).toBe(false)
	})

	it('works on the small preview first and swaps in the sharp one with the settings kept', async () => {
		const sharp = deferred<EditSource>()
		const { edit, settings, calls } = start([photo(1)], { load: async (_name, url) => url.endsWith('loupe') ? sharp.promise : sourceNamed(url) })
		await flushPromises()
		expect([edit.state.value, edit.settled.value]).toEqual(['ready', false])
		edit.session.change('exposure', 1)
		const small = edit.source.value

		const source = sourceNamed('sharp')
		sharp.resolve(source)
		await flushPromises()

		expect(edit.source.value).toBe(source)
		expect(edit.source.value).not.toBe(small)
		expect(settings()).toEqual(exposed(1))
		expect(edit.settled.value).toBe(true)
		expect(calls.loads).toEqual(['IMG_1/preview', 'IMG_1/loupe'])
	})

	it('keeps the small preview when the sharp one does not load', async () => {
		const { edit } = start([photo(1)], { load: async (_name, url) => url.endsWith('loupe') ? Promise.reject(new Error('404')) : sourceNamed(url) })
		await flushPromises()

		expect([edit.state.value, edit.settled.value]).toEqual(['ready', true])
		expect(edit.source.value).not.toBeNull()
	})

	it('keeps the small preview for Auto too when the device cannot take the sharp one, which it frees', async () => {
		const closed: string[] = []
		const large = { ...sourceNamed('sharp', closed), pixels: { width: 120, height: 80, close: () => void closed.push('sharp') } }
		const { edit, said } = start([photo(1)], { painter: createEditPainter(() => fakeWebGl({ maxTexture: 100 }).canvas), load: async (_name, url) => url.endsWith('loupe') ? large : sourceNamed('small', closed) })
		await flushPromises()

		expect([edit.state.value, edit.settled.value, closed]).toEqual(['ready', true, ['sharp']])
		edit.session.auto()
		expect(said.map(({ text }) => text)).toEqual(['Auto set the Light and Colour sliders'])
	})

	it('says that the photo could not be loaded, and loads it on Try again', async () => {
		let isBroken = true
		const { edit } = start([photo(1)], { load: async (_name, url) => isBroken ? Promise.reject(new Error('404')) : sourceNamed(url) })
		await flushPromises()
		expect([edit.state.value, edit.problem.value, edit.settled.value]).toEqual(['failed', 'This photo could not be loaded.', true])

		isBroken = false
		edit.retry()
		expect([edit.state.value, edit.problem.value]).toEqual(['loading', null])
		await flushPromises()

		expect(edit.state.value).toBe('ready')
	})

	it('says why a sidecar cannot be read, and never offers its edit as neutral', async () => {
		const { edit } = start([photo(1)], { read: async () => ({ failed: 'malformed' }) })
		await flushPromises()

		expect(edit.state.value).toBe('failed')
		expect(edit.problem.value).toBe('The sidecar is not well-formed XML; honeycomb leaves it as it is')
	})

	// spec: EDIT-002.12
	it('is unavailable without WebGL2, and while the browser has taken the context away', async () => {
		const { edit } = start([photo(1)], { load: async () => Promise.reject(new EditingUnavailableError('no 2D context')) })
		await flushPromises()
		expect([edit.state.value, edit.problem.value]).toEqual(['unavailable', 'Editing is not available in this browser.'])

		const second = start([photo(1)])
		await flushPromises()
		second.edit.session.change('exposure', 1)
		second.edit.setAvailable(false)
		expect(second.edit.state.value).toBe('unavailable')
		second.edit.setAvailable(true)

		expect(second.edit.state.value).toBe('ready')
		expect(second.settings()).toEqual(exposed(1))
	})

	it('frees the pixels it no longer shows', async () => {
		const { scope, calls } = start([photo(1)])
		await flushPromises()
		expect(calls.closed).toEqual(['IMG_1/preview'])

		scope.stop()

		expect(calls.closed).toEqual(['IMG_1/preview', 'IMG_1/loupe'])
	})
})

describe('Done', () => {
	// spec: EDIT-004.9, EDIT-004.13
	it('writes the edit once per photo and hands the step with both edits over', async () => {
		const picture = pairOf(1)
		const { edit, calls, saved, context } = start([picture], { stored: new Map([[1, exposed(0.5)]]) })
		await flushPromises()
		edit.session.change('exposure', 1)

		const saving = edit.save()
		expect([edit.state.value, edit.settled.value]).toEqual(['saving', false])
		expect(saved).toEqual([])
		const pressedAgain = edit.save()
		expect(await Promise.all([saving, pressedAgain])).toEqual([true, true])

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }]])
		expect(saved).toHaveLength(1)
		expect(saved[0]!.stepped).toBe(false)
		expect(saved[0]!.step.changes).toMatchObject([{ picture, before: { settings: exposed(0.5) }, after: { settings: exposed(1) } }])
		expect(context.edits.editOf(picture)?.settings).toEqual(exposed(1))
		expect(edit.session.dirty.value).toBe(false)
	})

	// spec: EDIT-004.12, EDIT-004.13
	it('hands over what a failed save and the one after it did to the sidecars', async () => {
		const picture = pairOf(1)
		const [first, second] = ['first', 'second'].map((text) => ({ path: picture.sidecars[0]!.path, before: null, after: new TextEncoder().encode(text) }))
		const { edit, saved } = start([picture], {
			write: async (changes) => (changes[0]!.edit.settings?.values.exposure === 1 ? [failureOf(picture, 'locked', 1)] : []),
			traces: (write) => new Map([[picture, [write === 1 ? first! : second!]]]),
		})
		await flushPromises()
		edit.session.change('exposure', 1)
		expect(await edit.save()).toBe(false)
		edit.session.change('exposure', 2)
		expect(await edit.save()).toBe(true)
		edit.session.change('exposure', 3)
		expect(await edit.save()).toBe(true)

		expect(saved.map(({ step }) => step.changes[0]!.traces)).toEqual([[first, second], [second]])
	})

	// spec: EDIT-004.9
	it('writes and says nothing without a change, also after one that was taken back', async () => {
		const { edit, calls, saved, said } = start([photo(1)])
		expect(await edit.save()).toBe(true)
		await flushPromises()
		edit.session.change('exposure', 1)
		edit.session.undo()

		expect(await edit.save()).toBe(true)

		expect([calls.writes, saved, said]).toEqual([[], [], []])
	})

	// spec: EDIT-004.14
	it('removes the edit when everything is neutral again', async () => {
		const { edit, calls, settings } = start([photo(1)], { stored: new Map([[1, { ...exposed(0.5), crop: { cx: 0, cy: 0, w: 300, h: 200, angle: 2 } }]]) })
		await flushPromises()

		edit.session.reset()
		expect(settings().crop).toBeNull()
		expect(Object.values(settings().values).every((value) => value === 0 || value === 50)).toBe(true)
		edit.session.undo()
		expect(settings().values).toEqual({ exposure: 0.5 })
		edit.session.redo()
		await edit.save()

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: null }]])
	})

	// spec: EDIT-004.12
	it.each([
		['notPermitted', 'Could not save the edit. You may not change this sidecar or create files in its folder'],
		['locked', 'Could not save the edit. The sidecar is locked (another process is writing to it)'],
		['noSpace', 'Could not save the edit. No storage space left for the sidecar; free some space or ask the folder\'s owner'],
		['changed', 'Could not save the edit. The sidecar changed again while honeycomb wrote it'],
		['malformed', 'Could not save the edit. The sidecar is not well-formed XML; honeycomb leaves it as it is'],
		['unreachable', 'Could not save the edit. Could not reach the server'],
	] as const)('keeps the changes and says once why the save failed: %s', async (reason, text) => {
		const picture = photo(1)
		let failed: SidecarFailure[] = [failureOf(picture, reason)]
		const { edit, said, saved, settings } = start([picture], { write: async () => failed })
		await flushPromises()
		edit.session.change('exposure', 1)

		expect(await edit.save()).toBe(false)

		expect(said).toEqual([{ kind: 'error', text }])
		expect(edit.state.value).toBe('ready')
		expect([settings(), edit.session.dirty.value]).toEqual([exposed(1), true])
		expect(saved).toEqual([])

		failed = []
		expect(await edit.save()).toBe(true)
		expect(said).toEqual([])
		expect(saved).toHaveLength(1)
	})

	// spec: EDIT-004.12
	it('says that the device has no connection when it has none, and only for a save that did not arrive', async () => {
		vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
		const picture = photo(1)
		let failed: SidecarFailure[] = [failureOf(picture, 'unreachable')]
		const { edit, said } = start([picture], { write: async () => failed })
		await flushPromises()
		edit.session.change('exposure', 1)
		await edit.save()
		expect(said).toEqual([{ kind: 'error', text: 'No connection. Your changes are still here.' }])

		failed = [failureOf(picture, 'locked')]
		await edit.save()
		expect(said).toEqual([{ kind: 'error', text: 'Could not save the edit. The sidecar is locked (another process is writing to it)' }])
	})

	// spec: EDIT-004.12
	it('names the file when one sidecar of a pair failed', async () => {
		const picture = pairOf(1)
		const { edit, said } = start([picture], { write: async () => [failureOf(picture, 'locked', 1)] })
		await flushPromises()
		edit.session.change('exposure', 1)
		await edit.save()

		const file = picture.sidecars[1]!.path.split('/').at(-1)
		expect(said.map(({ text }) => text)).toEqual([`Could not save the edit to ${file}. The sidecar is locked (another process is writing to it)`])
	})

	// spec: EDIT-004.12
	it('keeps the changes when the write breaks off', async () => {
		const { edit, said, settings } = start([photo(1)], { write: async () => Promise.reject(new Error('Socket: ECONNRESET')) })
		await flushPromises()
		edit.session.change('exposure', 1)

		expect(await edit.save()).toBe(false)

		expect(said.map(({ text }) => text)).toEqual(['Could not save the edit. The server failed on the sidecar; the Nextcloud log names the cause'])
		expect([edit.state.value, settings()]).toEqual(['ready', exposed(1)])
	})
})

describe('Cancel', () => {
	// spec: EDIT-004.10
	it('writes nothing and leaves the edit as it was saved', async () => {
		const picture = photo(1)
		const { edit, calls, context, settings } = start([picture], { stored: new Map([[1, exposed(0.5)]]) })
		await context.edits.load(picture)
		await flushPromises()
		edit.session.change('exposure', 1)

		edit.cancel()

		expect(settings()).toEqual(exposed(0.5))
		expect(calls.writes).toEqual([])
		expect(context.edits.editOf(picture)?.settings).toEqual(exposed(0.5))
	})

	// spec: EDIT-004.10
	it('reads the edit again after a save that failed, which may have reached one sidecar of a pair', async () => {
		const picture = pairOf(1)
		const stored = new Map([[1, exposed(0.5)]])
		const { edit, context } = start([picture], { stored, write: async () => [failureOf(picture, 'locked', 1)] })
		await flushPromises()
		edit.session.change('exposure', 1)
		await edit.save()
		stored.set(1, exposed(1))

		edit.cancel()
		await flushPromises()

		expect(context.edits.editOf(picture)?.settings).toEqual(exposed(1))
	})
})

describe('stepping', () => {
	// spec: EDIT-004.11
	it('saves, then opens the next photo with its own edit and steps', async () => {
		const { edit, at, calls, saved, settings } = start([photo(1), photo(2)], { stored: new Map([[2, exposed(-1)]]) })
		await flushPromises()
		edit.session.change('exposure', 1)

		await edit.step(1)
		await flushPromises()

		expect(at.value).toBe(1)
		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }]])
		expect(saved.map(({ stepped }) => stepped)).toEqual([true])
		expect(settings()).toEqual(exposed(-1))
		expect([edit.session.canUndo.value, edit.state.value]).toEqual([false, 'ready'])
	})

	// spec: EDIT-004.11, EDIT-004.12
	it('stays when the save failed', async () => {
		const picture = photo(1)
		const { edit, at, settings } = start([picture, photo(2)], { write: async () => [failureOf(picture, 'locked')] })
		await flushPromises()
		edit.session.change('exposure', 1)

		await edit.step(1)

		expect(at.value).toBe(0)
		expect(settings()).toEqual(exposed(1))
	})

	// spec: EDIT-004.11
	it('does nothing for the photo that is open, whose changes stay unsaved and can be undone', async () => {
		const { edit, at, saved, calls, settings } = start([photo(1), photo(2)])
		await flushPromises()
		edit.session.change('exposure', 1)

		await edit.step(0)

		expect([at.value, calls.writes, saved]).toEqual([0, [], []])
		edit.session.undo()
		expect(settings()).toEqual(NO_CHANGE)
	})

	// spec: EDIT-004.11
	it('does nothing at the last photo and at the first, the changes kept unsaved', async () => {
		const { edit, at, calls } = start([photo(1)])
		await flushPromises()
		edit.session.change('exposure', 1)

		await edit.step(1)
		await edit.step(-1)

		expect([at.value, calls.writes, edit.session.dirty.value]).toEqual([0, [], true])
	})

	// spec: EDIT-004.11
	it('drops and frees a photo that arrives after the user stepped on', async () => {
		const late = deferred<EditSource>()
		const { edit, calls } = start([photo(1), photo(2)], { load: async (name, url) => name === 'IMG_1' ? late.promise : sourceNamed(url) })
		await edit.step(1)
		await flushPromises()
		const shown = edit.source.value
		expect(shown).not.toBeNull()

		late.resolve(sourceNamed('late', calls.closed))
		await flushPromises()

		expect(edit.source.value).toBe(shown)
		expect(calls.closed).toEqual(['late'])
	})

	it('keeps the open edit when the folder is listed anew with the same photo', async () => {
		const pictures = [photo(1)]
		const { edit, at, settings } = start(pictures)
		await flushPromises()
		edit.session.change('exposure', 1)

		pictures.push(photo(1))
		at.value = 1
		await flushPromises()

		expect(settings()).toEqual(exposed(1))
	})
})

describe('undo and redo inside the edit', () => {
	// spec: EDIT-004.8
	it('takes a drag as one step and knows whether there is one to take back or put again', async () => {
		const { edit, settings } = start([photo(1)])
		await flushPromises()
		const can = () => [edit.session.canUndo.value, edit.session.canRedo.value]
		expect(can()).toEqual([false, false])

		edit.session.gestureStart()
		edit.session.change('exposure', 0.5)
		edit.session.change('exposure', 1)
		expect(edit.session.isDragging.value).toBe(true)
		edit.session.gestureEnd()
		expect(edit.session.isDragging.value).toBe(false)
		expect(can()).toEqual([true, false])

		edit.session.undo()
		expect(settings().values.exposure ?? 0).toBe(0)
		expect(can()).toEqual([false, true])
		edit.session.redo()
		expect(settings()).toEqual(exposed(1))
		expect(can()).toEqual([true, false])
	})

	it('changes nothing before the photo is there', () => {
		const { edit, settings, said } = start([photo(1)])

		edit.session.change('exposure', 1)
		edit.session.toggleGrayscale()
		edit.session.reset()
		edit.session.auto()

		expect([settings(), said]).toEqual([NO_CHANGE, []])
	})
})

describe('Auto', () => {
	// spec: EDIT-003.1
	it('sets the sliders of the rules as one step and says so with Undo', async () => {
		const before: EditSettings = { values: { clarity: 20 }, grayscale: false, crop: null }
		const { edit, said, settings } = start([photo(1)], { stored: new Map([[1, before]]) })
		await flushPromises()

		edit.session.auto()

		expect(settings()).toEqual(auto(DARK_STATS, before))
		expect(settings().values.exposure).toBeGreaterThan(0)
		expect(said.map(({ kind, text }) => [kind, text])).toEqual([['toast', 'Auto set the Light and Colour sliders']])
		said[0]!.undo!()
		expect(settings()).toEqual(before)
		expect(edit.session.canUndo.value).toBe(false)
	})

	// spec: EDIT-003.1
	it('takes its Undo away with the next change, which it would undo instead', async () => {
		const { edit, said } = start([photo(1)])
		await flushPromises()
		edit.session.auto()

		edit.session.change('contrast', 10)

		expect(said).toEqual([])
	})

	it('offers no Undo when the sliders already stood there', async () => {
		const { edit, said } = start([photo(1)], { stored: new Map([[1, auto(DARK_STATS, NO_CHANGE)]]) })
		await flushPromises()

		edit.session.auto()

		expect(said).toHaveLength(1)
		expect(said[0]!.undo).toBeUndefined()
	})
})

describe('Black and white', () => {
	it('is switched as one step', async () => {
		const { edit, settings } = start([photo(1)])
		await flushPromises()

		edit.session.toggleGrayscale()
		expect(settings().grayscale).toBe(true)
		edit.session.undo()

		expect(settings().grayscale).toBe(false)
	})
})

describe('turn, flip and crop', () => {
	const CROP = { cx: 50, cy: -20, w: 200, h: 100, angle: 4 }
	const CROPPED: EditSettings = { ...NO_CHANGE, crop: CROP }

	// spec: EDIT-005.5
	it.each([1, 2, 3, 4, 5, 6, 7, 8])('four turns and two flips give the crop and the orientation %s back, each as one step', async (orientation) => {
		const { edit, settings } = start([photo(1)], { stored: new Map([[1, CROPPED]]), orientation })
		await flushPromises()

		edit.session.turn('right')
		expect(settings().crop).toEqual({ cx: 20, cy: 50, w: 100, h: 200, angle: 4 })
		expect(edit.session.dirty.value).toBe(true)
		edit.session.undo()
		expect([settings().crop, edit.session.orientation.value]).toEqual([CROP, orientation])
		expect(edit.session.canUndo.value).toBe(false)

		for (let turn = 0; turn < 4; turn++) {
			edit.session.turn('left')
		}
		edit.session.flip()
		expect(settings().crop).toEqual({ cx: -50, cy: -20, w: 200, h: 100, angle: -4 })
		edit.session.flip()

		expect([settings().crop, edit.session.orientation.value]).toEqual([CROP, orientation])
		expect(edit.session.dirty.value).toBe(false)
	})

	// spec: EDIT-005.6
	it('Reset crop takes the crop and the angle away as one step and keeps the turn', async () => {
		const { edit, settings } = start([photo(1)], { stored: new Map([[1, CROPPED]]) })
		await flushPromises()
		edit.session.turn('right')
		edit.session.flip()
		const before = settings().crop

		edit.session.resetCrop()
		expect([settings().crop, edit.session.orientation.value]).toEqual([null, 5])
		edit.session.undo()

		expect([settings().crop, edit.session.orientation.value]).toEqual([before, 5])
	})

	// spec: EDIT-001.12, EDIT-004.10
	it('saves the turn with the edit in one write, and nothing on Cancel', async () => {
		const { edit, calls, saved } = start([photo(1)])
		await flushPromises()
		edit.session.turn('right')
		edit.cancel()
		expect([calls.writes, edit.session.orientation.value]).toEqual([[], 1])

		edit.session.changeCrop(CROP)
		edit.session.turn('right')
		expect(edit.turnedTo.value).toBe(6)
		const settings = edit.session.settings.value
		expect(await edit.save()).toBe(true)

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings, orientation: 6 }]])
		expect(saved[0]!.step.changes[0]).toMatchObject({ before: { orientation: 1, settings: null }, after: { orientation: 6, settings } })
		expect([edit.turnedTo.value, edit.session.dirty.value]).toEqual([null, false])
	})

	// spec: EDIT-001.12
	it('writes a turn alone, and no orientation with an edit that does not turn', async () => {
		const { edit, calls } = start([photo(1)])
		await flushPromises()
		edit.session.flip()
		await edit.save()
		edit.session.change('exposure', 1)
		await edit.save()

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: null, orientation: 2 }], [{ name: 'IMG_1', settings: exposed(1) }]])
	})

	// spec: EDIT-005.5
	it('keeps the turn and the crop after a failed save', async () => {
		const picture = photo(1)
		const { edit } = start([picture], { write: async () => [failureOf(picture, 'locked')] })
		await flushPromises()
		edit.session.changeCrop(CROP)
		edit.session.turn('left')
		const { crop } = edit.session.settings.value

		expect(await edit.save()).toBe(false)

		expect([edit.session.settings.value.crop, edit.session.orientation.value, edit.session.dirty.value]).toEqual([crop, 8, true])
	})

	// spec: EDIT-003.1
	it('Auto measures the crop where it lies on the loaded pixels', async () => {
		const { edit, calls } = start([photo(1)], { stored: new Map([[1, CROPPED]]) })
		await flushPromises()
		edit.session.turn('right')
		edit.session.flip()

		edit.session.auto()

		expect(calls.measured).toEqual([CROP])
	})

	it('changes nothing before the photo is there', () => {
		const { edit } = start([photo(1)])

		edit.session.turn('right')
		edit.session.flip()
		edit.session.changeCrop(CROP)
		edit.session.resetCrop()

		expect([edit.session.orientation.value, edit.session.settings.value.crop, edit.session.canUndo.value]).toEqual([1, null, false])
	})
})
