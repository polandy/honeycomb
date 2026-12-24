// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A turn of the picture, as the rotate buttons and keys give it. */
export type TurnDirection = 'left' | 'right'

/** What a picture shows on top of how its file is stored: the CSS transform and whether it swaps width and height. */
export interface DisplayTurn {
	readonly css: string
	readonly swapsAxes: boolean
}

/** A 2x2 matrix [a, b, c, d] in screen coordinates (y down), row by row. */
type Matrix = readonly [number, number, number, number]

/** The EXIF orientation 1 to 8 as the matrix that maps the stored image to the upright one (`docs/dev/specs/loupe/LOUPE-004-rotation.md`). */
const MATRICES: Readonly<Record<number, Matrix>> = {
	1: [1, 0, 0, 1],
	2: [-1, 0, 0, 1],
	3: [-1, 0, 0, -1],
	4: [1, 0, 0, -1],
	5: [0, 1, 1, 0],
	6: [0, -1, 1, 0],
	7: [0, -1, -1, 0],
	8: [0, 1, -1, 0],
}

const NORMAL = 1
const QUARTER_RIGHT: Matrix = MATRICES[6]!
const QUARTER_LEFT: Matrix = MATRICES[8]!
const MIRROR: Matrix = MATRICES[2]!

/** The orientation of an untouched picture. */
export function normalOrientation(): number {
	return NORMAL
}

/** The EXIF orientation a value states, normal when it is none or not 1 to 8. */
export function orientationOf(value: number | null): number {
	return value !== null && Number.isInteger(value) && value in MATRICES ? value : NORMAL
}

/** The orientation after a quarter turn to the left or right of what the picture shows. */
export function rotateOrientation(orientation: number, direction: TurnDirection): number {
	return orientationBy(direction === 'right' ? QUARTER_RIGHT : QUARTER_LEFT, orientation)
}

/** The orientation after mirroring what the picture shows left to right. */
export function flipOrientation(orientation: number): number {
	return orientationBy(MIRROR, orientation)
}

/** The turn to show on an image the browser or a preview already shows upright by its file's own orientation (`fileOrientation`), so that it shows `effective`. */
export function displayTurn(effective: number, fileOrientation: number | null): DisplayTurn {
	const [a, b, c, d] = multiply(matrixOf(effective), transpose(matrixOf(orientationOf(fileOrientation))))
	const identity = a === 1 && d === 1 && b === 0 && c === 0
	return { css: identity ? '' : `matrix(${a}, ${c}, ${b}, ${d}, 0, 0)`, swapsAxes: a === 0 }
}

/** The orientation that shows the picture of `orientation` moved by `change`. */
function orientationBy(change: Matrix, orientation: number): number {
	const moved = multiply(change, matrixOf(orientation))
	return Number(Object.keys(MATRICES).find((key) => same(MATRICES[Number(key)]!, moved)))
}

/** The matrix of an orientation; normal for a value that is none. */
function matrixOf(orientation: number): Matrix {
	return MATRICES[orientationOf(orientation)]!
}

/** The product of two matrices; `+ 0` keeps a negative zero out of the result. */
function multiply(left: Matrix, right: Matrix): Matrix {
	const [a, b, c, d] = left
	const [e, f, g, h] = right
	return [a * e + b * g + 0, a * f + b * h + 0, c * e + d * g + 0, c * f + d * h + 0]
}

/** The inverse of an orthogonal matrix, its transpose. */
function transpose(matrix: Matrix): Matrix {
	const [a, b, c, d] = matrix
	return [a, c, b, d]
}

/** Whether two matrices are equal. */
function same(left: Matrix, right: Matrix): boolean {
	return left.every((value, index) => value === right[index])
}
