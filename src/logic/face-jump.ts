// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Side } from './compare-pair.ts'
import type { CompareView, PaneGeometry, ShareRect } from './compare-view.ts'

import { clampView } from './compare-view.ts'

/** What J and Shift J jump to. */
export type JumpKind = 'face' | 'eyes'

/** The share of the pane a jumped-to box fills (SERIES-010.21). */
export const FACE_FILL = 0.8

/** Where the eyes sit in a face box from forehead to chin, as shares of its height (ADR 0096). */
const EYES_TOP = 0.2
const EYES_BOTTOM = 0.55

/** The faces of A and of B. */
export type PairFaces = readonly [readonly ShareRect[], readonly ShareRect[]]

/** A jump: the face's number from 0, the leader's count, each side's box and the side that alone has a face of that number, null when both do. */
export interface FaceJump {
	readonly number: number
	readonly count: number
	readonly boxes: readonly [ShareRect, ShareRect]
	readonly only: Side | null
}

/** The vertical centre of a box. */
const middleOf = (box: ShareRect) => box.y + box.height / 2

/** Faces in reading order: rows top down, a centre within half the smaller height of the row's first counts as that row, left to right within it. */
export function readingOrder(faces: readonly ShareRect[]): ShareRect[] {
	const rows: ShareRect[][] = []
	for (const face of [...faces].sort((a, b) => middleOf(a) - middleOf(b))) {
		const row = rows.at(-1)
		const first = row?.[0]
		if (row !== undefined && first !== undefined && middleOf(face) - middleOf(first) <= Math.min(face.height, first.height) / 2) {
			row.push(face)
		} else {
			rows.push([face])
		}
	}
	return rows.flatMap((row) => row.sort((a, b) => a.x + a.width / 2 - (b.x + b.width / 2)))
}

/** The eye box of a face: its band from 20 % to 55 % of the height. */
export function eyesOf(face: ShareRect): ShareRect {
	return { x: face.x, y: face.y + face.height * EYES_TOP, width: face.width, height: face.height * (EYES_BOTTOM - EYES_TOP) }
}

/** The jump after face number `previous` (-1 before the first); A leads, B when A has none; null without faces (SERIES-010.21). */
export function faceJump(faces: PairFaces, previous: number, kind: JumpKind): FaceJump | null {
	const [a, b] = [readingOrder(faces[0]), readingOrder(faces[1])]
	const leader = a.length > 0 ? a : b
	if (leader.length === 0) {
		return null
	}
	const number = (previous + 1) % leader.length
	const boxOf = (own: readonly ShareRect[]) => {
		const face = own[number] ?? leader[number]!
		return kind === 'eyes' ? eyesOf(face) : face
	}
	return { number, count: leader.length, boxes: [boxOf(a), boxOf(b)], only: number < a.length && number < b.length ? null : (a.length > 0 ? 0 : 1) }
}

/** The view that fills FACE_FILL of the pane with a box, kept between Fit and 400 %. */
export function boxView(box: ShareRect, geometry: PaneGeometry): CompareView {
	const { pane, image } = geometry
	const scale = FACE_FILL * Math.min(pane.width / (box.width * image.width), pane.height / (box.height * image.height))
	return clampView({ scale, cx: (box.x + box.width / 2) * image.width, cy: (box.y + box.height / 2) * image.height, fit: false }, geometry)
}
