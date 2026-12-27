// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RenderLimit } from '../logic/edit/export-size.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { DisplayTurn } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'
import type { TurnOf } from '../shared/turn-context.ts'
import type { EditSource } from './edit-source.ts'

import { exportSize } from '../logic/edit/export-size.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { imageMember, LOUPE_TIER, loupeSources } from '../logic/image-tiers.ts'
import { displayTurn, normalOrientation, orientationOf } from '../logic/orientation.ts'
import { sourceOfImage } from './edit-source.ts'
import { context2dOf, createCanvas } from './webgl-support.ts'

/** The preview tiers an edit is drawn from: the small one at once, then the loupe's. */
export const PHOTO_TIER = { PREVIEW: 'preview', LOUPE: 'loupe' } as const

/** One of those tiers. */
export type PhotoTier = typeof PHOTO_TIER[keyof typeof PHOTO_TIER]

/** The pixels, the size and the orientation of a picture as the loupe shows it. */
export interface PhotoSources {
	/** The EXIF orientation the picture is shown in, the user's turn included. */
	orientationOf(picture: Picture<SourceEntry>): number
	/** The size of the stored photo, before its orientation. */
	sizeOf(picture: Picture<SourceEntry>): Promise<Size>
	urlOf(picture: Picture<SourceEntry>, tier: PhotoTier): string
	/** The URL of the largest preview the server has. */
	fullUrlOf(picture: Picture<SourceEntry>): string
	/** The pixels at the URL, upright in the orientation, and within the limit where one is given and they are longer than its edge or are turned. */
	load(picture: Picture<SourceEntry>, url: string, orientation: number, limit?: RenderLimit): Promise<EditSource>
}

/** What the sources are made with; a test replaces the browser's part. */
interface PhotoSourceSeams {
	readonly imageUrl: ImageUrlFor
	readonly turnOf: TurnOf
	readonly loadImage?: (url: string) => Promise<HTMLImageElement>
	readonly turnImage?: (image: HTMLImageElement, turn: DisplayTurn, size: Size) => Promise<ImageBitmap>
	readonly sourceOf?: (image: HTMLImageElement | ImageBitmap, size: Size) => EditSource
}

/** Leaves the pixels at their own size. */
const NO_LIMIT: RenderLimit = { edge: Infinity, area: Infinity }
const ORIENTATIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const

/** Loads and decodes an image off the page. */
async function decodedImage(url: string): Promise<HTMLImageElement> {
	const image = new Image()
	image.src = url
	await image.decode()
	return image
}

/** The numbers of a turn's CSS matrix, which a canvas takes in the same order. */
function matrixOf({ css }: DisplayTurn): readonly number[] {
	return (css.match(/-?\d+/g) ?? []).map(Number)
}

/** The size of the image once turned, within the limit. */
function turnedSize({ naturalWidth, naturalHeight }: HTMLImageElement, { swapsAxes }: DisplayTurn, limit: RenderLimit): Size {
	const { width, height } = exportSize({ width: naturalWidth, height: naturalHeight }, null, null, limit)
	return swapsAxes ? { width: height, height: width } : { width, height }
}

/** The image with the turn drawn into its pixels, at the size of the turned picture. */
async function turnedImage(image: HTMLImageElement, turn: DisplayTurn, { width, height }: Size): Promise<ImageBitmap> {
	const { naturalWidth, naturalHeight } = image
	const scale = Math.max(width, height) / Math.max(naturalWidth, naturalHeight)
	const canvas = Object.assign(createCanvas(), { width, height })
	const context = context2dOf(canvas)
	const [a = 1, b = 0, c = 0, d = 1] = matrixOf(turn)
	context.setTransform(a * scale, b * scale, c * scale, d * scale, width / 2, height / 2)
	context.drawImage(image, -naturalWidth / 2, -naturalHeight / 2)
	return createImageBitmap(canvas)
}

/** The sources of the app's pictures: the loupe's previews, turned as the user turned the photo. */
export function photoSources({ imageUrl, turnOf, loadImage = decodedImage, turnImage = turnedImage, sourceOf = sourceOfImage }: PhotoSourceSeams): PhotoSources {
	const urlOf = (picture: Picture<SourceEntry>, tier: PhotoTier) => loupeSources(imageMember(picture), imageUrl)[tier]

	/** The orientation whose turn, on a preview upright by its file's own, is the one the loupe shows. */
	function shownOrientation(picture: Picture<SourceEntry>): number {
		const { css } = turnOf(picture)
		const own = imageMember(picture).orientation
		return ORIENTATIONS.find((orientation) => displayTurn(orientation, own).css === css) ?? normalOrientation()
	}

	/** The listed size; without one the shape of the preview at the loupe tier's size. */
	async function sizeOf(picture: Picture<SourceEntry>): Promise<Size> {
		const { width, height, orientation } = imageMember(picture)
		if (width !== null && height !== null) {
			return { width, height }
		}
		const { naturalWidth, naturalHeight } = await loadImage(urlOf(picture, PHOTO_TIER.PREVIEW))
		const edge = Math.max(naturalWidth, naturalHeight)
		return orientedSize({ width: LOUPE_TIER * naturalWidth / edge, height: LOUPE_TIER * naturalHeight / edge }, orientationOf(orientation))
	}

	return {
		orientationOf: shownOrientation,
		sizeOf,
		urlOf,
		fullUrlOf: (picture) => loupeSources(imageMember(picture), imageUrl).full,
		load: async (picture, url, orientation, limit = NO_LIMIT) => {
			const [stored, image] = await Promise.all([sizeOf(picture), loadImage(url)])
			const turn = displayTurn(orientation, imageMember(picture).orientation)
			const isKept = turn.css === '' && Math.max(image.naturalWidth, image.naturalHeight) <= limit.edge
			const pixels = isKept ? image : await turnImage(image, turn, turnedSize(image, turn, limit))
			return sourceOf(pixels, orientedSize(stored, orientation))
		},
	}
}

/** Frees the pixels of a source that is no longer shown. */
export function releaseSource({ pixels }: EditSource): void {
	if ('close' in pixels) {
		pixels.close()
	}
}
