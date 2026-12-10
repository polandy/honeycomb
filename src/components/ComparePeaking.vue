<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { EdgeMask } from '../logic/focus-peaking.ts'
import type { PeakingResult } from '../series/compare-peaking.ts'

import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { paintPeaking } from '../series/compare-analysis.ts'

const props = defineProps<{
	/** The side's last peaking answer and the part of the photo it covers, null while none came. */
	result: PeakingResult | null
}>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

/** The edge mask of a measured answer. */
const edges = computed((): EdgeMask | null => (props.result?.answer.result === 'measured' ? props.result.answer.mask : null))

/** Where the mask sits on the photo, in percent of it. */
const place = computed(() => {
	const part = props.result?.part
	return part === undefined ? {} : { left: `${part.x * 100}%`, top: `${part.y * 100}%`, width: `${part.width * 100}%`, height: `${part.height * 100}%` }
})

/** Tints the edges in the success colour. */
function paint() {
	if (canvas.value !== null && edges.value !== null) {
		paintPeaking(canvas.value, edges.value, getComputedStyle(canvas.value).getPropertyValue('--color-success'))
	}
}

onMounted(paint)
watch(edges, paint)
</script>

<template>
	<canvas
		v-show="edges !== null"
		ref="canvas"
		class="compare-two__peaking"
		:style="place"
		aria-hidden="true" />
</template>

<style scoped>
.compare-two__peaking {
	position: absolute;
	pointer-events: none;
}
</style>
