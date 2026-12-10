// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { fitView, maxScale } from '../../../src/logic/compare-view.ts'
import { boxView, eyesOf, FACE_FILL, faceJump, readingOrder } from '../../../src/logic/face-jump.ts'

const RIGHT = { x: 0.6, y: 0.2, width: 0.2, height: 0.2 }
const LEFT = { x: 0.1, y: 0.22, width: 0.2, height: 0.2 }
const BELOW = { x: 0.4, y: 0.6, width: 0.2, height: 0.2 }

describe('readingOrder', () => {
	// spec: SERIES-010.21
	it('puts faces in rows top down and left to right within a row', () => {
		expect(readingOrder([RIGHT, BELOW, LEFT])).toEqual([LEFT, RIGHT, BELOW])
	})

	// spec: SERIES-010.21
	it('starts a new row once a centre lies more than half the smaller height lower', () => {
		const lower = { x: 0, y: 0.31, width: 0.2, height: 0.2 }
		const same = { x: 0, y: 0.3, width: 0.2, height: 0.2 }

		expect(readingOrder([RIGHT, lower])).toEqual([RIGHT, lower])
		expect(readingOrder([RIGHT, same])).toEqual([same, RIGHT])
		expect(readingOrder([])).toEqual([])
	})
})

describe('eyesOf', () => {
	// spec: SERIES-010.21
	it('is the band from 20 % to 55 % of the face height', () => {
		const eyes = eyesOf({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })

		expect(eyes.x).toBe(0.1)
		expect(eyes.width).toBe(0.3)
		expect(eyes.y).toBeCloseTo(0.28)
		expect(eyes.height).toBeCloseTo(0.14)
	})
})

describe('faceJump', () => {
	// spec: SERIES-010.21
	it('goes through the faces in reading order and starts over', () => {
		const faces = [[RIGHT, LEFT, BELOW], [BELOW, LEFT, RIGHT]] as const

		const first = faceJump(faces, -1, 'face')!
		const second = faceJump(faces, first.number, 'face')!
		const third = faceJump(faces, second.number, 'face')!

		expect(first).toEqual({ number: 0, count: 3, boxes: [LEFT, LEFT], both: true })
		expect(second.boxes).toEqual([RIGHT, RIGHT])
		expect(third.boxes).toEqual([BELOW, BELOW])
		expect(faceJump(faces, third.number, 'face')!.number).toBe(0)
	})

	// spec: SERIES-010.21
	it('gives the eyes of the face of that number', () => {
		expect(faceJump([[RIGHT, LEFT], [LEFT]], -1, 'eyes')).toEqual({ number: 0, count: 2, boxes: [eyesOf(LEFT), eyesOf(LEFT)], both: true })
	})

	// spec: SERIES-010.21
	it('shows the leader box on a side with fewer faces, B leading when A has none', () => {
		expect(faceJump([[LEFT, RIGHT], [BELOW]], 0, 'face')).toEqual({ number: 1, count: 2, boxes: [RIGHT, RIGHT], both: false })
		expect(faceJump([[], [RIGHT, LEFT]], -1, 'face')).toEqual({ number: 0, count: 2, boxes: [LEFT, LEFT], both: false })
	})

	// spec: SERIES-010.21
	it('gives nothing without faces in either photo', () => {
		expect(faceJump([[], []], -1, 'face')).toBeNull()
	})
})

describe('boxView', () => {
	const geometry = { pane: { width: 500, height: 400 }, image: { width: 1000, height: 800 }, dpr: 1 }

	// spec: SERIES-010.21
	it('fills 80 % of the pane with the box, centred on it', () => {
		expect(FACE_FILL).toBe(0.8)
		expect(boxView({ x: 0.3, y: 0.3, width: 0.2, height: 0.2 }, geometry)).toEqual({ scale: 2, cx: 400, cy: 320, fit: false })
	})

	// spec: SERIES-010.21
	it('never goes above 400 % nor below Fit', () => {
		expect(boxView({ x: 0.5, y: 0.5, width: 0.01, height: 0.01 }, geometry).scale).toBe(maxScale(geometry))
		expect(boxView({ x: 0, y: 0, width: 1, height: 1 }, geometry)).toEqual(fitView(geometry))
	})
})
