// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditContext } from '../../../src/edit/edit-context.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'
import type { Rotation } from '../../../src/sidecars/rotation-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { provideEditContext } from '../../../src/edit/edit-context.ts'
import { takeBack } from '../../../src/edit/take-back.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { displayTurn } from '../../../src/logic/orientation.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { editStep } from '../../../src/logic/undo.ts'
import { logger } from '../../../src/shared/logger.ts'
import { useAppRotation } from '../../../src/sidecars/rotation-flow.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { exposed, pairOf, photo, SIZE, writeOf } from './edit-fakes.ts'
import { CREATED, server } from './sidecar-server.ts'

const JPG = 101
const CR3 = 102
const LONE = photo(1)
const PAIR = pairOf(1)
const CRS = 'xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"'

/** A sidecar as another program lays it out, its properties attributes on lines of their own. */
function sidecar(...lines: readonly string[]) {
	return `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"${lines.map((line) => `\n    ${line}`).join('')}/>
 </rdf:RDF>
</x:xmpmeta>
`
}
const RATED = sidecar('xmp:Rating="3"')
const WITH_SETTINGS = sidecar(CRS, 'xmp:Rating="3"', 'crs:Version="9.0"', 'crs:ProcessVersion="11.0"', 'crs:HasSettings="True"', 'crs:Exposure2012="+0.50"', 'crs:Contrast2012="+10"', 'crs:HueAdjustmentRed="+5"')
/** What honeycomb reads of it. */
const BRIGHT: EditSettings = { values: { exposure: 0.5, contrast: 10 }, grayscale: false, crop: null }
/** The same property as a child element, as ExifTool writes it. */
const ELEMENTS = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:Rating>3</xmp:Rating>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
`
/** Two descriptions with one property twice cannot be patched, so a save writes it anew. */
const TWICE = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:xmp="http://ns.adobe.com/xap/1.0/" ${CRS}><rdf:Description rdf:about="" crs:Exposure2012="+0.50"/><rdf:Description rdf:about="" xmp:Rating="3" crs:Exposure2012="+0.50"/></rdf:RDF></x:xmpmeta>`

/** The editing and the rotation of the app over a server that holds the sidecars. */
function app(sidecars: Readonly<Record<number, string>>) {
	const at = server(Object.keys(sidecars).map(Number))
	const put = (fileId: number, text: string) => at.put(fileId, new TextEncoder().encode(text))
	Object.entries(sidecars).forEach(([fileId, text]) => put(Number(fileId), text))
	const errors: { text: string, details: readonly string[], isClosed: boolean, again: () => void }[] = []
	/** The waits before a locked sidecar is tried again; `during` runs in each. */
	const pauses = { count: 0, during: () => undefined as unknown }
	let rotation: Rotation | undefined
	let context: EditContext | undefined
	mount(defineComponent({ setup() {
		rotation = useAppRotation(at.sync)
		context = provideEditContext({
			sync: at.sync,
			toast: { show: () => () => undefined, showError: (text, action, details = []) => {
				const error = { text, details, isClosed: false, again: () => action!.run() }
				errors.push(error)
				return () => {
					error.isClosed = true
				}
			} },
			imageUrl: (fileId, size) => `/${fileId}/${size}`,
			turnOf: rotation.turnOf,
			setOrientation: rotation.set,
			loads: createLoadQueue(async () => undefined, 1),
			flushWrites: async () => undefined,
			viewState: { loadViewState: async () => ({}), saveViewState: async () => undefined },
			pairing: () => DEFAULT_PAIRING_SETTINGS,
			listFolders: async () => [],
			listEntries: async () => ({ entries: [] }) as never,
			reloadFolder: () => undefined,
			jobs: { register: () => undefined },
			pause: async () => {
				pauses.count++
				await pauses.during()
			},
		})
		return () => null
	} }))
	/** Saves the edit as Done and a paste do, and answers its change. */
	async function save(picture: Picture<ListingEntry>, before: EditWrite, after: EditWrite) {
		const { failed, traces } = await context!.write([{ picture, edit: after, ...(before.orientation === after.orientation ? {} : { orientation: after.orientation }) }])
		expect(failed).toEqual([])
		return { picture, before, after, traces: traces.get(picture) ?? [] }
	}
	/** Undoes the step, or redoes it. */
	async function run(step: ReturnType<typeof editStep>, back: boolean) {
		context!.effect(step, back)
		await flushPromises()
	}
	const rate = (picture: Picture<ListingEntry>, rating: 4 | 5) => at.sync.write([picture], () => ({ ...UNDECIDED, rating }), ['rating'])
	return { at, put, errors, pauses, context: context!, rotation: rotation!, save, run, rate }
}

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
})

describe('undo of a saved edit', () => {
	// spec: EDIT-004.13
	it.each([
		['one without settings', RATED, null],
		['one written as elements', ELEMENTS, null],
		['one with settings of another program', WITH_SETTINGS, BRIGHT],
		['one that was written anew', TWICE, exposed(0.5)],
		['one that declares the settings without having any', sidecar(CRS, 'xmp:Rating="3"'), null],
	])('gives the sidecar its bytes back: %s', async (_name, text, settings) => {
		const { at, save, run } = app({ [JPG]: text })
		const change = await save(LONE, writeOf(settings), writeOf({ values: { exposure: 1, vignette: -30 }, grayscale: true, crop: { cx: 0, cy: 0, w: 300, h: 200, angle: 0 } }))
		expect(at.text(JPG)).not.toBe(text)

		await run(editStep([change]), true)

		expect(at.text(JPG)).toBe(text)
	})

	// spec: EDIT-004.13
	it('gives both sidecars of a pair their own bytes back, redoes the edit and undoes it again', async () => {
		const { at, save, run } = app({ [JPG]: RATED, [CR3]: WITH_SETTINGS })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(2)))])
		const saved = [at.text(JPG), at.text(CR3)]

		for (let round = 0; round < 2; round++) {
			await run(step, true)
			expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, WITH_SETTINGS])
			await run(step, false)
			expect([at.text(JPG), at.text(CR3)]).toEqual(saved)
		}
	})

	// spec: EDIT-004.13
	it.each([['turn', 6], ['flip', 2]])('takes the orientation of a %s away that the sidecar did not have', async (_name, orientation) => {
		const { at, save, run, rotation } = app({ [JPG]: RATED })
		const change = await save(LONE, writeOf(null), writeOf(null, orientation))
		expect(at.property(JPG, 'tiff:Orientation')).toBe(String(orientation))

		await run(editStep([change]), true)

		expect(at.text(JPG)).toBe(RATED)
		expect(rotation.turnOf(LONE)).toEqual(displayTurn(1, 1))
	})

	// spec: EDIT-004.13
	it('gives an orientation back that the sidecar had, also after a rating', async () => {
		const turned = (rating: number) => sidecar('xmlns:tiff="http://ns.adobe.com/tiff/1.0/"', `xmp:Rating="${rating}"`, 'tiff:Orientation="3"')
		const { at, save, run, rate } = app({ [JPG]: turned(3) })
		const change = await save(LONE, writeOf(null, 3), writeOf(exposed(1), 6))
		await rate(LONE, 5)

		await run(editStep([change]), true)

		expect(at.text(JPG)).toBe(turned(5))
	})
})

describe('undo of a saved edit after another write', () => {
	const rated = (text: string) => text.replace('xmp:Rating="3"', 'xmp:Rating="5"')

	// spec: EDIT-004.13
	it.each([
		['without settings', RATED, null, exposed(2)],
		['with settings of another program', WITH_SETTINGS, BRIGHT, { ...BRIGHT, values: { exposure: 2, contrast: 10 } }],
		['with an unused declaration', sidecar(CRS, 'xmp:Rating="3"'), null, exposed(2)],
	])('keeps a rating set in between and takes only the edit back: a sidecar %s', async (_name, text, settings, edited) => {
		const { at, save, run, rate } = app({ [JPG]: text })
		const change = await save(LONE, writeOf(settings), writeOf(edited, 6))
		await rate(LONE, 5)

		await run(editStep([change]), true)

		expect(at.text(JPG)).toBe(rated(text))
	})

	// spec: EDIT-004.13
	it('keeps a rating that was written in the same save', async () => {
		const { at, save, run, rate } = app({ [JPG]: RATED })
		const [change] = await Promise.all([save(LONE, writeOf(null), writeOf(exposed(1))), rate(LONE, 5)])
		expect(at.saves).toHaveLength(1)

		await run(editStep([change]), true)

		expect(at.text(JPG)).toBe(rated(RATED))
	})

	// spec: EDIT-004.13, XMP-003.61
	it('leaves another program\'s rating when a rating is undone in the same save', async () => {
		const { at, put, save, context, rate } = app({ [JPG]: RATED })
		await rate(LONE, 4)
		const { before, traces } = await save(LONE, writeOf(null), writeOf(exposed(1)))
		const savesBefore = at.saves.length
		at.beforeNextSave(() => put(JPG, at.text(JPG).replace('xmp:Rating="4"', 'xmp:Rating="5"')))

		const [undone] = await Promise.all([
			at.sync.write([LONE], () => ({ ...UNDECIDED, rating: 3 }), ['rating'], undefined, undefined, () => ({ ...UNDECIDED, rating: 4 })),
			context.write([{ picture: LONE, edit: before, takesBack: traces }]),
		])

		// The refused save and the one merged over the other program's.
		expect(at.saves).toHaveLength(savesBefore + 2)
		expect(at.text(JPG)).toBe(rated(RATED))
		expect(undone).toMatchObject({ written: 0, failed: [{ stated: { rating: 5 } }] })
	})

	// spec: EDIT-004.13
	it('keeps a setting changed elsewhere, shows it, and keeps it through redo', async () => {
		const { at, put, save, run, context } = app({ [JPG]: RATED })
		const listed = photo(1, SIZE)
		const step = editStep([await save(listed, writeOf(null), writeOf({ values: { exposure: 1, contrast: 20 }, grayscale: false, crop: null }))])
		at.beforeNextSave(() => put(JPG, at.text(JPG).replace('crs:Contrast2012="+20"', 'crs:Contrast2012="+35"')))

		await run(step, true)

		expect([at.property(JPG, 'crs:Exposure2012'), at.property(JPG, 'crs:Contrast2012'), at.property(JPG, 'crs:HasSettings')]).toEqual([undefined, '+35', 'True'])
		expect(context.edits.editOf(listed)?.settings?.values).toMatchObject({ contrast: 35 })
		await run(step, false)
		expect([at.property(JPG, 'crs:Exposure2012'), at.property(JPG, 'crs:Contrast2012')]).toEqual(['+1.00', '+35'])
	})

	// spec: EDIT-004.13
	it('keeps a turn the loupe made in between', async () => {
		const { at, save, run, rotation } = app({ [JPG]: RATED })
		const change = await save(LONE, writeOf(null), writeOf(exposed(1), 6))
		await rotation.rotate(LONE, 'right')

		await run(editStep([change]), true)

		expect([at.property(JPG, 'tiff:Orientation'), at.property(JPG, 'crs:Exposure2012')]).toEqual(['3', undefined])
		expect(rotation.turnOf(LONE)).toEqual(displayTurn(3, 1))
	})

	// spec: EDIT-004.13
	it('takes two saved edits back that are undone at once', async () => {
		const { at, save, context } = app({ [JPG]: RATED })
		const first = await save(LONE, writeOf(null), writeOf(exposed(1), 6))
		const second = await save(LONE, first.after, writeOf(exposed(2), 6))

		context.effect(editStep([second]), true)
		context.effect(editStep([first]), true)
		await flushPromises()

		expect(at.text(JPG)).toBe(RATED)
	})
})

describe('undo of a saved edit that one sidecar refuses', () => {
	// spec: EDIT-004.13
	it('takes the other one back by Try again, and redoes both', async () => {
		const { at, save, run, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const saved = at.text(CR3)
		at.locked.add(CR3)

		await run(step, true)
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, saved])
		at.locked.clear()
		errors[0]!.again()
		await flushPromises()
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])

		await run(step, false)
		expect([at.text(JPG), at.text(CR3)]).toEqual([saved, saved])
	})

	// spec: EDIT-004.13
	it('leaves a sidecar alone that already held the edit before the save', async () => {
		const { at, save, run } = app({ [JPG]: RATED, [CR3]: RATED })
		const held = (await save(PAIR, writeOf(null), writeOf(exposed(1))), at.text(CR3))
		at.put(JPG, new TextEncoder().encode(RATED))
		await at.sync.readEdit(PAIR, SIZE, { kind: 'rendered' }, 1, {})
		const change = await save(PAIR, writeOf(null), writeOf(exposed(1)))

		await run(editStep([change]), true)

		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, held])
	})
})

describe('undo of a saved edit while a sidecar is locked', () => {
	// spec: EDIT-004.22
	it.each([['undo', true], ['redo', false]])('tries the %s again once the lock is gone, without a word', async (_name, back) => {
		const { at, save, run, errors, pauses } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const saved = at.text(CR3)
		if (!back) {
			await run(step, true)
		}
		at.locked.add(CR3)
		pauses.during = () => at.locked.clear()

		await run(step, back)

		const wanted = back ? RATED : saved
		expect([at.text(JPG), at.text(CR3)]).toEqual([wanted, wanted])
		expect(pauses.count).toBe(1)
		expect(errors).toEqual([])
	})

	// spec: EDIT-004.22
	it('gives up after three more tries and names the sidecar that keeps the edit', async () => {
		const { at, save, run, errors, pauses } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const saved = at.text(CR3)
		at.locked.add(CR3)

		await run(step, true)

		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, saved])
		expect(pauses.count).toBe(3)
		expect(errors.map(({ text, details }) => [text, details])).toEqual([['Could not undo the edit in IMG_1.CR3.xmp. The sidecar is locked (another process is writing to it)', []]])
	})

	// spec: EDIT-004.22
	it('names every sidecar that keeps the edit, each with its reason', async () => {
		const { at, save, run, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		at.locked.add(CR3)
		at.drop(JPG)

		await run(step, true)

		expect(errors.map(({ text, details }) => [text, details])).toEqual([[
			'Could not undo the edit in 2 sidecars',
			['IMG_1.JPG.xmp: The sidecar is gone; reload the folder', 'IMG_1.CR3.xmp: The sidecar is locked (another process is writing to it)'],
		]])
	})

	// spec: EDIT-004.22
	it('leaves a sidecar it has written alone when the same edit is saved again while it waits', async () => {
		const { at, put, save, run, pauses } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const saved = at.text(JPG)
		at.locked.add(CR3)
		pauses.during = () => {
			at.locked.clear()
			put(JPG, saved)
			return at.sync.readEdit(PAIR, SIZE, { kind: 'rendered' }, 1, {})
		}

		await run(step, true)

		expect([at.text(JPG), at.text(CR3)]).toEqual([saved, RATED])
	})

	// spec: EDIT-004.22
	it.each([['undo', true, 3], ['redo', false, 6]])('keeps a turn the loupe makes while the %s of a turn waits, and shows it', async (_name, back, orientation) => {
		const { at, save, run, rotation, pauses, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1), 6))])
		if (!back) {
			await run(step, true)
		}
		at.locked.add(CR3)
		pauses.during = () => {
			at.locked.clear()
			return rotation.rotate(PAIR, 'right')
		}

		await run(step, back)

		expect(errors).toEqual([])
		expect([at.property(JPG, 'tiff:Orientation'), at.property(CR3, 'tiff:Orientation')]).toEqual([String(orientation), String(orientation)])
		expect([at.property(JPG, 'crs:Exposure2012'), at.property(CR3, 'crs:Exposure2012')]).toEqual(back ? [undefined, undefined] : ['+1.00', '+1.00'])
		expect(rotation.turnOf(PAIR)).toEqual(displayTurn(orientation, 1))
	})

	// spec: EDIT-004.22
	it('keeps a rating set while it waits', async () => {
		const { at, save, run, rate, pauses } = app({ [JPG]: RATED })
		const step = editStep([await save(LONE, writeOf(null), writeOf(exposed(1)))])
		at.locked.add(JPG)
		pauses.during = () => {
			at.locked.clear()
			return rate(LONE, 5)
		}

		await run(step, true)

		expect(at.text(JPG)).toBe(RATED.replace('xmp:Rating="3"', 'xmp:Rating="5"'))
	})
})

describe('undo of an edit whose save the server failed on after it wrote', () => {
	/** Saves the edit of a pair whose RAW sidecar is written but answered as failed, then saves it again as *Done* does. */
	async function savedTwice() {
		const shown = app({ [JPG]: RATED, [CR3]: RATED })
		const after = writeOf(exposed(1))
		shown.at.failsAfterWrite.add(CR3)
		const first = await shown.context.write([{ picture: PAIR, edit: after }])
		shown.at.failsAfterWrite.clear()
		expect(first.failed.map(({ path, reason }) => [path, reason])).toEqual([['/P/IMG_1.CR3.xmp', 'failed']])
		const second = await shown.save(PAIR, writeOf(null), after)
		return { ...shown, step: editStep([{ ...second, traces: [...first.traces.get(PAIR) ?? [], ...second.traces] }]) }
	}

	// spec: EDIT-004.22
	it('takes the edit back in both sidecars', async () => {
		const { at, run, step } = await savedTwice()

		await run(step, true)

		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-004.22
	it('redoes both when the undo was written but answered as failed', async () => {
		const { at, save, run, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const saved = at.text(CR3)
		at.failsAfterWrite.add(CR3)
		await run(step, true)
		expect(errors.map(({ text }) => text)).toEqual(['Could not undo the edit in IMG_1.CR3.xmp. The server failed on the sidecar; the Nextcloud log names the cause'])
		at.failsAfterWrite.clear()
		errors[0]!.again()
		await flushPromises()

		await run(step, false)

		expect([at.text(JPG), at.text(CR3)]).toEqual([saved, saved])
	})
})

describe('undo of an edit whose RAW sidecar the failed save created', () => {
	const jpgOnly = { ...PAIR, sidecars: PAIR.sidecars.slice(0, 1) }

	/** Saves an edit that creates the RAW sidecar, which the server answers as failed, written or not. */
	async function created(isWritten: boolean) {
		const shown = app({ [JPG]: RATED })
		shown.at[isWritten ? 'failsAfterWrite' : 'failsBeforeWrite'].add(CREATED)
		const change = { picture: jpgOnly, before: writeOf(null), after: writeOf(exposed(1)) }
		const { failed, traces } = await shown.context.write([{ picture: jpgOnly, edit: change.after }])
		expect(failed.map(({ path, reason }) => [path, reason])).toEqual([['/P/IMG_1.CR3.xmp', 'failed']])
		shown.at.failsAfterWrite.clear()
		shown.at.failsBeforeWrite.clear()
		return { ...shown, change: { ...change, traces: traces.get(jpgOnly)! } }
	}

	// spec: EDIT-004.22
	it.each([['written', true], ['not written', false]])('leaves nothing of the edit in it when it was %s', async (_name, isWritten) => {
		const { at, run, errors, change } = await created(isWritten)

		await run(editStep([change]), true)

		expect(errors).toEqual([])
		expect(at.text(JPG)).toBe(RATED)
		expect(at.text(CREATED)).not.toContain('camera-raw-settings')
		expect(at.property(CREATED, 'xmp:Rating')).toBe('3')
	})

	// spec: EDIT-004.22
	it('takes the decision as it is now into one that was not written', async () => {
		const { at, run, change } = await created(false)
		await at.sync.write([jpgOnly], () => ({ ...UNDECIDED, rating: 5 }), ['rating'], new Map([[jpgOnly, new Set(['/P/IMG_1.JPG.xmp'])]]))
		expect(at.property(JPG, 'xmp:Rating')).toBe('5')

		await run(editStep([change]), true)

		expect([at.property(JPG, 'xmp:Rating'), at.property(CREATED, 'xmp:Rating')]).toEqual(['5', '5'])
		expect(at.text(CREATED)).not.toContain('camera-raw-settings')
	})

	// spec: EDIT-004.22
	it('is named with the other sidecar that cannot be read, and taken back by Try again', async () => {
		const { at, context, run, errors } = app({ [JPG]: RATED })
		at.failsBeforeWrite.add(JPG)
		at.failsAfterWrite.add(CREATED)
		const { traces } = await context.write([{ picture: jpgOnly, edit: writeOf(exposed(1)) }])
		at.failsBeforeWrite.clear()
		at.failsAfterWrite.clear()
		at.hooks.unreachable = true

		await run(editStep([{ picture: jpgOnly, before: writeOf(null), after: writeOf(exposed(1)), traces: traces.get(jpgOnly)! }]), true)

		expect(errors.map(({ details }) => details)).toEqual([['IMG_1.JPG.xmp: Could not reach the server', 'IMG_1.CR3.xmp: Could not reach the server']])
		expect(at.text(CREATED)).toContain('camera-raw-settings')
		at.hooks.unreachable = false
		errors[0]!.again()
		await flushPromises()
		expect(at.text(JPG)).toBe(RATED)
		expect(at.text(CREATED)).not.toContain('camera-raw-settings')
	})

	// spec: EDIT-004.22
	it('is named and not created while the other sidecar cannot be read', async () => {
		const { at, context, run, errors } = app({ [JPG]: RATED })
		at.failsBeforeWrite.add(JPG).add(CREATED)
		const { traces } = await context.write([{ picture: jpgOnly, edit: writeOf(exposed(1)) }])
		at.failsBeforeWrite.clear()
		at.hooks.unreachable = true
		const savesBefore = at.saves.length

		await run(editStep([{ picture: jpgOnly, before: writeOf(null), after: writeOf(exposed(1)), traces: traces.get(jpgOnly)! }]), true)

		expect(errors.map(({ details }) => details)).toEqual([['IMG_1.JPG.xmp: Could not reach the server', 'IMG_1.CR3.xmp: Could not reach the server']])
		expect(at.saves).toHaveLength(savesBefore)
	})

	// spec: EDIT-006.12
	it('leaves nothing of the edit in it when a paste is undone', async () => {
		const { at, context, change } = await created(true)

		const { taken, failed } = await takeBack([change], { context, onAnswer: () => undefined, isStopped: () => false })

		expect([taken.length, failed]).toEqual([1, []])
		expect(at.text(JPG)).toBe(RATED)
		expect(at.text(CREATED)).not.toContain('camera-raw-settings')
	})

	// spec: EDIT-004.22
	it('is named while the server still refuses it', async () => {
		const { at, run, errors, change } = await created(true)
		at.locked.add(CREATED)

		await run(editStep([change]), true)

		expect(errors.map(({ text }) => text)).toEqual(['Could not undo the edit in IMG_1.CR3.xmp. The sidecar is locked (another process is writing to it)'])
	})
})

describe('undo steps that wait behind one another', () => {
	/** Two edits saved one after the other on the pair, whose RAW sidecar is locked. */
	async function twoEdits() {
		const shown = app({ [JPG]: RATED, [CR3]: RATED })
		const first = await shown.save(PAIR, writeOf(null), writeOf(exposed(1)))
		const second = await shown.save(PAIR, first.after, writeOf(exposed(2)))
		shown.context.edits.keep(PAIR, second.after)
		shown.at.locked.add(CR3)
		const heard: [string, boolean][] = []
		return { ...shown, older: editStep([first]), newer: editStep([second]), heard }
	}

	// spec: EDIT-004.22
	it('leaves the older edit alone while the newer one could not be taken back, then takes both back', async () => {
		const { at, context, errors, older, newer, heard } = await twoEdits()

		context.effect(newer, true, (isDone) => heard.push(['newer', isDone]))
		context.effect(older, true, (isDone) => heard.push(['older', isDone]))
		await flushPromises()

		expect(heard).toEqual([['newer', false], ['older', false]])
		expect(errors).toHaveLength(1)
		expect(context.edits.editOf(PAIR)?.settings?.values).toMatchObject({ exposure: 2 })
		at.locked.clear()
		context.effect(newer, true)
		context.effect(older, true)
		await flushPromises()
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-004.22
	it('keeps the newer edit when the older one, which waited behind it, is redone', async () => {
		const { at, context, older, newer } = await twoEdits()
		const saved = at.text(CR3)

		context.effect(newer, true)
		context.effect(older, true, () => at.locked.clear())
		context.effect(older, false)
		await flushPromises()

		expect(at.text(CR3)).toBe(saved)
		expect(at.property(JPG, 'crs:Exposure2012')).toBe('+1.00')
		context.effect(newer, true)
		context.effect(older, true)
		await flushPromises()
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-004.22
	it.each([['failed', 4], ['went well', 1]])('writes an edit saved meanwhile only after the undo, and takes every edit back when that %s', async (name, freeAt) => {
		const { at, save, context, errors, older, newer, pauses } = await twoEdits()
		let saving: ReturnType<typeof save> | undefined
		pauses.during = () => {
			saving ??= save(PAIR, writeOf(exposed(2)), writeOf(exposed(3)))
			if (pauses.count === freeAt) {
				at.locked.clear()
			}
		}

		context.effect(newer, true, () => at.locked.clear())
		await flushPromises()
		const third = editStep([await saving!])
		expect(errors).toHaveLength(name === 'failed' ? 1 : 0)
		expect([at.property(JPG, 'crs:Exposure2012'), at.property(CR3, 'crs:Exposure2012')]).toEqual(['+3.00', '+3.00'])
		context.effect(third, true)
		if (errors.length > 0) {
			context.effect(newer, true)
		}
		context.effect(older, true)
		await flushPromises()

		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-004.22
	it('is not held back by a failed undo of the same step that was redone since', async () => {
		const { at, context, newer, pauses } = await twoEdits()
		pauses.during = () => {
			if (pauses.count > 3) {
				at.locked.clear()
			}
		}

		context.effect(newer, true)
		context.effect(newer, false)
		context.effect(newer, true)
		await flushPromises()

		expect([at.property(JPG, 'crs:Exposure2012'), at.property(CR3, 'crs:Exposure2012')]).toEqual(['+1.00', '+1.00'])
	})

	// spec: EDIT-004.22
	it('takes the older edit back when the newer one was free in time', async () => {
		const { at, context, errors, older, newer, pauses } = await twoEdits()
		pauses.during = () => at.locked.clear()

		context.effect(newer, true)
		context.effect(older, true)
		await flushPromises()

		expect(errors).toEqual([])
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-004.22
	it('takes the edit of another photo back although the undo before it failed', async () => {
		const { at, save, context } = app({ [JPG]: RATED, [CR3]: RATED })
		const [one, other] = [editStep([await save(LONE, writeOf(null), writeOf(exposed(1)))]), editStep([await save(photo(2), writeOf(null), writeOf(exposed(1)))])]
		at.locked.add(CR3)

		context.effect(other, true)
		context.effect(one, true)
		await flushPromises()

		expect(at.text(JPG)).toBe(RATED)
	})

	// spec: EDIT-004.22
	it('says nothing of an undo that failed after the step was asked for again', async () => {
		const { at, context, errors, newer } = await twoEdits()
		const saved = at.text(JPG)

		context.effect(newer, true)
		context.effect(newer, false)
		await flushPromises()

		expect(errors).toEqual([])
		expect([at.text(JPG), at.text(CR3)]).toEqual([saved, saved])
	})

	// spec: EDIT-004.22
	it('closes the message of a failed undo once the step is asked for again', async () => {
		const { context, errors, newer } = await twoEdits()
		context.effect(newer, true)
		await flushPromises()
		expect(errors.map(({ isClosed }) => isClosed)).toEqual([false])

		context.effect(newer, false)

		expect(errors.map(({ isClosed }) => isClosed)).toEqual([true])
	})
})

describe('undo of a saved edit whose sidecar changes under it', () => {
	// spec: EDIT-004.22
	it('names the sidecar that changes under every write, and takes it back by Try again', async () => {
		const { at, save, run, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		at.hooks.beforeSave = () => at.put(CR3, new TextEncoder().encode(at.text(CR3)))

		await run(step, true)

		expect(at.text(JPG)).toBe(RATED)
		expect(errors.map(({ text }) => text)).toEqual(['Could not undo the edit in IMG_1.CR3.xmp. The sidecar changed again while honeycomb wrote it'])
		at.hooks.beforeSave = undefined
		errors[0]!.again()
		await flushPromises()
		expect(at.text(CR3)).toBe(RATED)
	})

	// spec: EDIT-004.22
	it('names both sidecars when the request breaks off, and takes both back by Try again', async () => {
		const { at, save, run, errors } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		at.beforeNextSave(() => {
			throw new Error('aborted')
		})

		await run(step, true)

		expect(errors.map(({ details }) => details)).toEqual([['IMG_1.JPG.xmp: Could not reach the server', 'IMG_1.CR3.xmp: Could not reach the server']])
		errors[0]!.again()
		await flushPromises()
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})
})

describe('what an undo tells the history', () => {
	// spec: EDIT-004.22
	it('is that it failed, and once Try again wrote the rest that it is done', async () => {
		const { at, save, errors, context } = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await save(PAIR, writeOf(null), writeOf(exposed(1)))])
		const heard: boolean[] = []
		at.locked.add(CR3)
		context.effect(step, true, (isDone) => heard.push(isDone))
		await flushPromises()
		expect(heard).toEqual([false])
		at.locked.clear()

		errors[0]!.again()
		await flushPromises()

		expect(heard).toEqual([false, true])
	})
})

describe('undo of a turn of several photos that one refuses', () => {
	const other = photo(2)

	/** The step that turned both photos, and what the sidecars hold after it. */
	async function turned() {
		const shown = app({ [JPG]: RATED, [CR3]: RATED })
		const step = editStep([await shown.save(LONE, writeOf(null), writeOf(exposed(1), 6)), await shown.save(other, writeOf(null), writeOf(exposed(1), 6))])
		return { ...shown, step, saved: shown.at.text(CR3) }
	}

	// spec: EDIT-004.13
	it.each([['undo', true], ['redo', false]])('leaves the photo that is done alone on Try again of an %s step', async (_name, back) => {
		const { at, run, errors, step, saved } = await turned()
		const [from, to] = back ? [saved, RATED] : [RATED, saved]
		if (!back) {
			await run(step, true)
		}
		at.locked.add(CR3)
		await run(step, back)
		expect([at.text(JPG), at.text(CR3)]).toEqual([to, from])
		at.locked.clear()

		errors[0]!.again()
		await flushPromises()

		expect([at.text(JPG), at.text(CR3)]).toEqual([to, to])
	})

	// spec: EDIT-004.13
	it.each([['undo', true, 6], ['redo', false, 3]])('keeps a turn the loupe made before Try again of an %s step, and shows it throughout', async (_name, back, orientation) => {
		const { at, run, errors, step, saved, rotation } = await turned()
		if (!back) {
			await run(step, true)
		}
		at.locked.add(CR3)
		await run(step, back)
		at.locked.clear()
		await rotation.rotate(LONE, 'right')
		const inLoupe = at.text(JPG)
		expect(at.property(JPG, 'tiff:Orientation')).toBe(String(orientation))

		errors[0]!.again()
		await Promise.resolve()
		expect(rotation.turnOf(LONE)).toEqual(displayTurn(orientation, 1))
		await flushPromises()

		expect([at.text(JPG), at.text(CR3)]).toEqual([inLoupe, back ? RATED : saved])
		expect(rotation.turnOf(LONE)).toEqual(displayTurn(orientation, 1))
	})

	// spec: EDIT-004.13
	it('redoes nothing on a photo whose undo was refused, also when the loupe turned it since', async () => {
		const { at, run, step, saved, rotation, context } = await turned()
		at.locked.add(CR3)
		await run(step, true)
		at.locked.clear()
		await rotation.rotate(other, 'right')
		const inLoupe = at.text(CR3)
		expect(at.property(CR3, 'tiff:Orientation')).toBe('3')

		await run(step, false)

		expect([at.text(JPG), at.text(CR3)]).toEqual([saved, inLoupe])
		expect(rotation.turnOf(other)).toEqual(displayTurn(3, 1))
		expect(context.edits.editOf(other)?.settings?.values).toMatchObject({ exposure: 1 })
	})
})

describe('undo of an edit that created the sidecar', () => {
	// spec: EDIT-004.13
	it('keeps the sidecar and leaves nothing of the edit in it', async () => {
		const bare = pictureOf(listingEntry(1, '/P/IMG_1.JPG', SIZE))
		const { at, save, run, rate } = app({})
		const change = await save(bare, writeOf(null), writeOf(exposed(1), 6))
		const created = at.text(CREATED)
		await rate(bare, 5)

		await run(editStep([change]), true)

		expect(created).toContain('crs:ProcessVersion')
		expect(at.text(CREATED)).not.toContain('camera-raw-settings')
		expect([at.property(CREATED, 'tiff:Orientation'), at.property(CREATED, 'xmp:Rating')]).toEqual(['1', '5'])
	})
})

describe('undo of a paste onto several photos', () => {
	const go = { onAnswer: () => undefined, isStopped: () => false }

	// spec: EDIT-004.13
	it('gives every sidecar its bytes back, and as one step puts the paste back and takes it away again', async () => {
		const other = photo(2)
		const { at, save, run, context } = app({ [JPG]: RATED, [CR3]: WITH_SETTINGS })
		const changes = [await save(LONE, writeOf(null), writeOf(exposed(2), 6)), await save(other, writeOf(BRIGHT), writeOf(exposed(2)))]
		const pasted = [at.text(JPG), at.text(CR3)]

		const { taken } = await takeBack(changes, { context, ...go })

		expect(taken).toHaveLength(2)
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, WITH_SETTINGS])
		const step = editStep(taken)
		await run(step, true)
		expect([at.text(JPG), at.text(CR3)]).toEqual(pasted)
		await run(step, false)
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, WITH_SETTINGS])
	})

	// spec: EDIT-006.12
	it('tries a locked sidecar again, and leaves the photo for another try when the lock stays', async () => {
		const { at, save, context, pauses } = app({ [JPG]: RATED, [CR3]: RATED })
		const change = await save(PAIR, writeOf(null), writeOf(exposed(1)))
		at.locked.add(CR3)

		const stuck = await takeBack([change], { context, ...go })
		expect(stuck.failed.map(({ path, reason }) => [path, reason])).toEqual([['/P/IMG_1.CR3.xmp', 'locked']])
		expect(pauses.count).toBe(3)
		pauses.during = () => at.locked.clear()
		const { taken, failed } = await takeBack(stuck.left, { context, ...go })

		expect([taken.length, failed, pauses.count]).toEqual([1, [], 4])
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
	})

	// spec: EDIT-006.12
	it('leaves a sidecar it has written alone when the same edit comes back while another one is locked', async () => {
		const { at, put, save, context, pauses } = app({ [JPG]: RATED, [CR3]: RATED })
		const change = await save(PAIR, writeOf(null), writeOf(exposed(1)))
		const pasted = at.text(JPG)
		at.locked.add(CR3)
		pauses.during = () => {
			at.locked.clear()
			put(JPG, pasted)
			return at.sync.readEdit(PAIR, SIZE, { kind: 'rendered' }, 1, {})
		}

		await takeBack([change], { context, ...go })

		expect([at.text(JPG), at.text(CR3)]).toEqual([pasted, RATED])
	})

	// spec: EDIT-004.13
	it('puts both sidecars of a pair back that were taken back in two tries', async () => {
		const { at, save, run, context } = app({ [JPG]: RATED, [CR3]: RATED })
		const change = await save(PAIR, writeOf(null), writeOf(exposed(1)))
		const pasted = at.text(CR3)
		at.locked.add(CR3)
		const { left } = await takeBack([change], { context, ...go })
		at.locked.clear()

		const { taken } = await takeBack(left, { context, ...go })
		expect([at.text(JPG), at.text(CR3)]).toEqual([RATED, RATED])
		await run(editStep(taken), true)

		expect([at.text(JPG), at.text(CR3)]).toEqual([pasted, pasted])
	})
})
