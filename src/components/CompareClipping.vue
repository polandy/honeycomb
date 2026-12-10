<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PreviewAnalysis } from '../series/compare-analysis.ts'

import { onMounted, useTemplateRef, watch } from 'vue'
import { paintClipping } from '../series/compare-analysis.ts'

const props = defineProps<{
	/** The clipping masks of the photo, null while its preview is analysed. */
	clipping: PreviewAnalysis['clipping'] | null
}>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

/** Tints the clipped highlights in the error colour and the shadows in the info colour. */
function paint() {
	const target = canvas.value
	if (target === null || props.clipping === null) {
		return
	}
	const style = getComputedStyle(target)
	paintClipping(target, props.clipping, { highlights: style.getPropertyValue('--color-error'), shadows: style.getPropertyValue('--color-info') })
}

onMounted(paint)
watch(() => props.clipping, paint)
</script>

<template>
	<canvas ref="canvas" class="compare-two__clipping" aria-hidden="true" />
</template>

<style scoped>
.compare-two__clipping {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
}
</style>
