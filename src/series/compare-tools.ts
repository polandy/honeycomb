// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CropMap } from '../logic/compare-crop.ts'
import type { Geometries, Side } from '../logic/compare-pair.ts'
import type { CompareView } from '../logic/compare-view.ts'
import type { JumpKind } from '../logic/face-jump.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { LoadedFaces } from './compare-faces.ts'
import type { PeakingTarget, PeakingWorker } from './compare-peaking.ts'

import { computed, watch } from 'vue'
import { visibleRect } from '../logic/compare-view.ts'
import { boxView } from '../logic/face-jump.ts'
import { partDisplay, previewMegapixels } from '../logic/focus-peaking.ts'
import { isEmbeddedPreview } from '../logic/image-tiers.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { useCompareFaces } from './compare-faces.ts'
import { useComparePeaking } from './compare-peaking.ts'

const LETTERS = ['A', 'B'] as const

/** What the peaking, the sharper hint and the face jump read from the compare and tell it. */
export interface CompareToolsHost {
	readonly pictures: () => readonly [Picture<ListingEntry>, Picture<ListingEntry>]
	readonly fullUrls: () => readonly [string, string]
	readonly views: () => readonly [CompareView, CompareView]
	readonly geometries: () => Geometries
	/** How each side's edited picture lies on its preview, null where it is the preview. */
	readonly crops: () => readonly [CropMap | null, CropMap | null]
	readonly peakingOn: () => boolean
	readonly hintOn: () => boolean
	/** The zoom text of a side after a jump, as the zoom chip says it. */
	readonly zoomText: (side: Side) => string
	readonly show: (views: readonly [CompareView, CompareView]) => void
	readonly say: (status: string) => void
	readonly startPeaking: () => PeakingWorker
	readonly loadFaces: (picture: Picture<ListingEntry>) => Promise<LoadedFaces>
}

/** Focus peaking, the sharper hint and the face and eye jump of the compare (SERIES-010.16 to SERIES-010.21). */
export function useCompareTools(host: CompareToolsHost) {
	/** A side's peaking target, or none while its pane is unmeasured. */
	function targetOf(side: Side): PeakingTarget | null {
		const view = host.views()[side]
		const geometry = host.geometries()[side]
		const map = host.crops()[side]
		const shown = visibleRect(view, geometry)
		const part = map === null ? shown : map.toPreview(shown)
		const factor = view.scale * geometry.dpr
		const display = map === null ? partDisplay(view, geometry) : { width: Math.round(part.width * map.preview.width * factor), height: Math.round(part.height * map.preview.height * factor) }
		if (display.width < 1 || display.height < 1) {
			return null
		}
		return { url: host.fullUrls()[side], embeddedPreview: isEmbeddedPreview(host.pictures()[side]), part, display }
	}

	const targets = computed((): readonly [PeakingTarget | null, PeakingTarget | null] => (host.peakingOn() || host.hintOn() ? [targetOf(0), targetOf(1)] : [null, null]))
	const peaking = useComparePeaking(() => targets.value, host.startPeaking, (side, error) => {
		logger.error('Could not compute the focus peaking', { error })
		host.say(t('honeycomb', 'Focus peaking of {name} could not be computed.', { name: host.pictures()[side].baseName }))
	})

	/** The masks to draw, null while peaking is off. */
	const masks = computed(() => (host.peakingOn() ? peaking.results.value : null))

	/** Each caption's note: the sharper hint, or why its peaking is skipped. */
	const notes = computed(() => ([0, 1] as const).map((side) => {
		const answer = peaking.results.value[side]?.answer
		if (answer?.result === 'skipped') {
			return t('honeycomb', 'No peaking: preview {megapixels} MP', { megapixels: previewMegapixels(answer.pixels) })
		}
		const hint = peaking.hint.value
		if (!host.hintOn() || hint?.kind !== 'sharper' || hint.side !== side) {
			return null
		}
		return hint.percent === null ? t('honeycomb', 'Sharper') : t('honeycomb', 'Sharper +{percent} %', { percent: hint.percent })
	}))

	watch(() => (host.hintOn() ? peaking.hint.value?.kind : undefined), (kind) => {
		if (kind === 'even') {
			host.say(t('honeycomb', 'About as sharp in the visible part.'))
		}
	})

	const faces = useCompareFaces(host.pictures, host.loadFaces)
	watch(faces.state, (state) => {
		if (state?.failed === true) {
			host.say(t('honeycomb', 'The face regions of a photo could not be read.'))
		}
	})

	/** Why Face and Eyes are disabled, or null when they can jump. */
	const noFaces = computed(() => {
		const state = faces.state.value
		if (state === null) {
			return t('honeycomb', 'Reading the face regions…')
		}
		return state.any ? null : t('honeycomb', 'No face regions in these photos\' XMP.')
	})

	/** Zooms both photos to the next face or its eyes and says which. */
	function jump(kind: JumpKind) {
		const next = faces.jump(kind)
		if (next === null) {
			return
		}
		const geometries = host.geometries()
		const [a, b] = ([0, 1] as const).map((side) => host.crops()[side]?.toFrame(next.boxes[side]) ?? next.boxes[side])
		host.show([boxView(a!, geometries[0]), boxView(b!, geometries[1])])
		const values = { number: next.number + 1, count: next.count, zoom: host.zoomText(next.only ?? 0), side: LETTERS[next.only ?? 0] }
		const sentences = kind === 'face'
			? [t('honeycomb', 'Face {number} of {count}, in both photos ({zoom}).', values), t('honeycomb', 'Face {number} of {count}, in photo {side} only ({zoom}).', values)]
			: [t('honeycomb', 'Eyes {number} of {count}, in both photos ({zoom}).', values), t('honeycomb', 'Eyes {number} of {count}, in photo {side} only ({zoom}).', values)]
		host.say(sentences[next.only === null ? 0 : 1]!)
	}

	return { masks, notes, noFaces, jump }
}
