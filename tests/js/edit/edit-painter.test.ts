// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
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
