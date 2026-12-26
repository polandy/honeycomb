// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'

import { describe, expect, it, vi } from 'vitest'
import { createEditPainter } from '../../../src/edit/edit-painter.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { exposed, sourceNamed } from './edit-fakes.ts'
import { fakeWebGl } from './fake-webgl.ts'

const CROP = { cx: 0, cy: 0, w: 300, h: 200, angle: 0 }

/** A painter that gets the fake contexts in turn, and a target whose 2D context records what it draws. */
function painterOf(fakes = [fakeWebGl()]) {
	const left = [...fakes]
	const newCanvas = vi.fn(() => (left.shift() ?? { canvas: document.createElement('canvas') }).canvas)
	const target = document.createElement('canvas')
	const copied: unknown[] = []
	Object.assign(target, { getContext: () => ({ drawImage: (image: unknown) => copied.push(image) }) })
	return { painter: createEditPainter(newCanvas), newCanvas, target, copied, fakes }
}

describe('the edited photo of the loupe', () => {
	// spec: EDIT-004.9
	it('is drawn as large as the pixels its crop keeps, and copied to the target', () => {
		const { painter, target, copied, fakes: [fake] } = painterOf()

		painter.paint(target, sourceNamed('a'), exposed(1))
		expect([target.width, target.height]).toEqual([6, 4])
		painter.paint(target, sourceNamed('a'), { ...exposed(1), crop: CROP })

		expect([target.width, target.height]).toEqual([3, 2])
		expect(copied).toEqual([fake!.canvas, fake!.canvas])
		expect(fake!.draws).toHaveLength(2)
	})

	it('uses one WebGL2 context for every photo and uploads a source once', () => {
		const { painter, target, newCanvas, fakes: [fake] } = painterOf()
		const source = sourceNamed('a')

		painter.paint(target, source, exposed(1))
		painter.paint(target, source, exposed(2))
		painter.paint(target, sourceNamed('b'), exposed(2))

		expect(newCanvas).toHaveBeenCalledTimes(1)
		expect(fake!.uploads).toHaveLength(4)
	})

	it('says which photo the device can take, without uploading it', () => {
		const { painter, fakes: [fake] } = painterOf([fakeWebGl({ maxTexture: 6 })])
		const large = { ...sourceNamed('a'), pixels: { width: 4, height: 7, close: () => undefined } }

		expect([painter.accepts(sourceNamed('a')), painter.accepts(large)]).toEqual([true, false])
		expect(fake!.uploads).toEqual([])
	})

	// spec: EDIT-002.12
	it('takes a new context once the browser took the first away, and says when there is none', () => {
		const { painter, target, fakes: [first, second] } = painterOf([fakeWebGl(), fakeWebGl()])
		painter.paint(target, sourceNamed('a'), exposed(1))
		first!.loseSilently()

		painter.paint(target, sourceNamed('b'), exposed(1))
		expect(second!.draws).toHaveLength(1)
		second!.loseSilently()

		expect(() => painter.paint(target, sourceNamed('c'), exposed(1))).toThrow(EditingUnavailableError)
	})
})

describe('the first picture of a context', () => {
	const wait = () => new Promise<void>((resolve) => {
		setImmediate(resolve)
	})

	/** Whether the promise has settled by now. */
	async function isSettled(promise: Promise<unknown>) {
		let settled = false
		void promise.finally(() => {
			settled = true
		})
		await wait()
		return settled
	}

	// spec: EDIT-007.16
	it('is waited for between frames and not by a read, once for everyone who asks', async () => {
		const { painter, target, fakes: [fake] } = painterOf()
		const source = sourceNamed('a')
		const [first, second] = [painter.prepare(source, exposed(1)), painter.prepare(sourceNamed('b'), exposed(2))]

		expect([await isSettled(first), await isSettled(second)]).toEqual([false, false])
		expect([fake!.draws.length, fake!.reads.length]).toEqual([1, 0])

		fake!.finish()
		await Promise.all([first, second])
		expect(fake!.fences.size).toBe(0)
		painter.paint(target, source, exposed(1))
		await painter.prepare(source, exposed(3))
		expect(fake!.draws).toHaveLength(2)
	})

	it('is waited for again on a new context, and a lost one ends the wait', async () => {
		const { painter, target, fakes: [first, second] } = painterOf([fakeWebGl(), fakeWebGl()])
		const waiting = painter.prepare(sourceNamed('a'), exposed(1))
		first!.loseSilently()
		await waiting
		painter.paint(target, sourceNamed('a'), exposed(1))

		second!.finish()
		await painter.prepare(sourceNamed('b'), exposed(1))
		expect(second!.draws).toHaveLength(2)
	})

	it('leaves a missing context to the draw, which says so each time', async () => {
		const { painter } = painterOf([])

		for (const source of [sourceNamed('a'), sourceNamed('b')]) {
			await painter.prepare(source, exposed(1))
			expect(() => painter.pixels(source, exposed(1))).toThrow(EditingUnavailableError)
		}
	})

	/** A photo whose maps cannot be loaded. */
	const broken = (): EditSource => ({ ...sourceNamed('broken'), get aux(): never {
		throw new RangeError('Invalid typed array length')
	} })
	const tooLarge = () => ({ ...sourceNamed('large'), pixels: { width: 4, height: 7, close: () => undefined } })

	// spec: EDIT-007.16
	it.each([
		['whose maps fail', broken, async (failed: Promise<void>) => expect(failed).rejects.toThrow(RangeError)],
		['the device cannot take', tooLarge, async (failed: Promise<void>) => expect(failed).resolves.toBeUndefined()],
	])('is waited for with the next photo after one %s', async (_name, bad, settles) => {
		const { painter, fakes: [fake] } = painterOf([fakeWebGl({ maxTexture: 6 })])
		await settles(painter.prepare(bad(), exposed(1)))

		const next = painter.prepare(sourceNamed('a'), exposed(1))
		expect(await isSettled(next)).toBe(false)
		expect([fake!.draws.length, fake!.reads.length]).toEqual([1, 0])
		fake!.finish()
		await next
		expect(painter.pixels(sourceNamed('a'), exposed(1)).width).toBe(6)
	})

	it('fails only for the photo that broke it, not for those that waited with it', async () => {
		const { painter, fakes: [fake] } = painterOf()
		const failed = painter.prepare(broken(), exposed(1))
		const waiting = [painter.prepare(sourceNamed('a'), exposed(1)), painter.prepare(sourceNamed('b'), exposed(1))]
		await expect(failed).rejects.toThrow(RangeError)
		fake!.finish()

		await expect(Promise.all(waiting)).resolves.toEqual([undefined, undefined])
		expect(fake!.draws).toHaveLength(1)
	})

	// spec: EDIT-002.12, EDIT-007.16
	it('is waited for on a new context when the browser took the last one away between two pictures', async () => {
		const { painter, target, fakes: [first, second] } = painterOf([fakeWebGl(), fakeWebGl()])
		first!.finish()
		await painter.prepare(sourceNamed('a'), exposed(1))
		painter.paint(target, sourceNamed('a'), exposed(1))
		first!.loseSilently()

		const next = painter.prepare(sourceNamed('b'), exposed(1))
		expect(await isSettled(next)).toBe(false)
		expect([second!.draws.length, second!.reads.length]).toEqual([1, 0])
		second!.finish()
		await next
		expect(painter.pixels(sourceNamed('b'), exposed(1)).width).toBe(6)
	})
})

describe('the pixels of an edited thumbnail', () => {
	// spec: EDIT-007.1
	it('are those its crop keeps, from the top row down, without a canvas between', () => {
		const { painter, copied, fakes: [fake] } = painterOf()

		const { width, height, data } = painter.pixels(sourceNamed('a'), { ...exposed(1), crop: CROP })

		expect([width, height]).toEqual([3, 2])
		// The fake numbers its rows from the bottom.
		expect([...data]).toEqual([...Array<number>(12).fill(1), ...Array<number>(12).fill(0)])
		expect(fake!.draws).toHaveLength(1)
		expect(copied).toEqual([])
	})
})

describe('the statistics Auto works on', () => {
	// spec: EDIT-003.1
	it('are those of the unedited photo inside the crop, at 480 px at most', () => {
		const { painter, fakes: [fake] } = painterOf()
		const large = sourceNamed('a', [], { width: 6000, height: 4000 })

		painter.measure(large, { ...exposed(1.5), grayscale: true, crop: { cx: 0, cy: 0, w: 3000, h: 1500, angle: 2 } })

		expect(fake!.viewports.at(-1)).toEqual([0, 0, 480, 240])
		const uniforms = [...fake!.draws.at(-1)!]
		expect(uniforms.filter(([name]) => /exposure/i.test(name)).map(([, value]) => value)).toEqual([[0]])
		expect(uniforms.flatMap(([, value]) => value)).toContain(3000)
	})

	it('never enlarges a small photo', () => {
		const { painter, fakes: [fake] } = painterOf()

		painter.measure(sourceNamed('a', [], { width: 60, height: 40 }), exposed(0))

		expect(fake!.viewports.at(-1)).toEqual([0, 0, 60, 40])
	})
})
