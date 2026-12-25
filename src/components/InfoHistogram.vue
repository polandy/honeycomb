<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { rgbHistogram } from '../logic/info-overlay/histogram.ts'

import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { context2dOf } from '../edit/webgl-support.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The counted picture, null while it loads. */
	histogram: ReturnType<typeof rgbHistogram> | null
}>()

const AFTER_RENDER = { flush: 'post' } as const

/** Twice the size on a wide screen, so the curves stay sharp at either size. */
const BITMAP = { width: 400, height: 224 } as const

/** Red, green and blue whose sum, where the curves overlap, is a neutral light grey. */
const CURVES = [['r', 'rgb(235 64 52 / 80%)'], ['g', 'rgb(60 200 90 / 80%)'], ['b', 'rgb(66 120 245 / 80%)']] as const

const canvas = useTemplateRef<HTMLCanvasElement>('curves')

/** What is drawn in a short form for tests: each channel's levels added up. */
const digest = computed(() => {
	const { histogram } = props
	return histogram === null ? undefined : CURVES.map(([channel]) => histogram[channel].reduce((sum, count, bin) => sum + count * bin, 0)).join('-')
})

/** Draws the three curves over each other; a clipped end taller than the rest is cut at the top. */
function draw() {
	const context = context2dOf(canvas.value!)
	const { width, height } = BITMAP
	context.clearRect(0, 0, width, height)
	const { histogram } = props
	if (histogram === null) {
		return
	}
	context.globalCompositeOperation = 'lighter'
	for (const [channel, colour] of CURVES) {
		const bins = histogram[channel]
		context.beginPath()
		context.moveTo(0, height)
		bins.forEach((count, bin) => context.lineTo(bin * width / (bins.length - 1), height * (1 - Math.min(1, count / Math.max(1, histogram.peak)))))
		context.lineTo(width, height)
		context.fillStyle = colour
		context.fill()
	}
	context.globalCompositeOperation = 'source-over'
}

onMounted(draw)
watch(() => props.histogram, draw, AFTER_RENDER)
</script>

<template>
	<div class="info-histogram">
		<canvas
			ref="curves"
			class="info-histogram__curves"
			role="img"
			:aria-label="t('honeycomb', 'Histogram')"
			:width="BITMAP.width"
			:height="BITMAP.height"
			:data-histogram="digest" />
	</div>
</template>

<style scoped>
.info-histogram {
	box-sizing: border-box;
	width: 148px;
	height: 84px;
	padding: var(--default-grid-baseline);
	border-radius: var(--border-radius-element);
	background: var(--honeycomb-photo-shade);
}

.info-histogram__curves {
	display: block;
	width: 100%;
	height: 100%;
}

@media (min-width: 900px) {
	.info-histogram {
		width: 200px;
		height: 112px;
	}
}
</style>
