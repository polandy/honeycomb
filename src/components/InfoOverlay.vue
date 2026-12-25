<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { rgbHistogram } from '../logic/info-overlay/histogram.ts'
import type { InfoState } from '../logic/info-overlay/state.ts'
import type { InfoLines } from '../loupe/info-overlay-text.ts'

import { computed } from 'vue'
import InfoHistogram from './InfoHistogram.vue'
import StarRating from './StarRating.vue'
import { cutMiddle } from '../logic/context-line.ts'
import { flagWord } from '../loupe/context-line-flow.ts'
import { capturedText, positionText, starsText } from '../loupe/info-overlay-text.ts'

const props = defineProps<{
	state: InfoState
	/** The counted picture, null while it loads. */
	histogram: ReturnType<typeof rgbHistogram> | null
	lines: InfoLines
}>()

const name = computed(() => cutMiddle(props.lines.name))
const captured = computed(() => capturedText(props.lines.captureTime))
</script>

<template>
	<div v-if="props.state !== 'off'" class="info-overlay" :data-state="props.state">
		<InfoHistogram v-if="props.state === 'histogram'" :histogram="props.histogram" />
		<template v-else>
			<p class="info-overlay__line">
				{{ positionText(props.lines) }}
			</p>
			<p class="info-overlay__line info-overlay__name">
				<span class="info-overlay__head">{{ name.head }}</span><span class="info-overlay__tail">{{ name.tail }}</span>
			</p>
			<p v-if="captured !== null" class="info-overlay__line">
				{{ captured }}
			</p>
			<p class="info-overlay__line">
				{{ flagWord(props.lines.flag) }}
				<template v-if="props.lines.rating > 0">
					· <StarRating readonly :rating="props.lines.rating" /><span class="hidden-visually">{{ starsText(props.lines.rating) }}</span>
				</template>
			</p>
		</template>
	</div>
</template>

<style scoped>
/* The photo under the overlay takes every tap, swipe and pinch (EDIT-009.8). */
.info-overlay {
	position: absolute;
	z-index: 1;
	inset-block-start: calc(var(--info-overlay-top, 0px) + 2 * var(--default-grid-baseline));
	inset-inline-start: calc(max(var(--info-overlay-start, 0px), env(safe-area-inset-left)) + 2 * var(--default-grid-baseline));
	box-sizing: border-box;
	max-width: calc(100% - max(var(--info-overlay-start, 0px), env(safe-area-inset-left)) - 4 * var(--default-grid-baseline));
	pointer-events: none;
}

.info-overlay__line {
	margin: 0;
	color: #fff;
	font-size: var(--font-size-small, 13px);
	line-height: 1.35;
	font-variant-numeric: tabular-nums;
	text-shadow: 0 0 2px var(--honeycomb-photo-shade), 0 1px 4px var(--honeycomb-photo-shade);
}

/* White like the rest: the stars' own colour is lost on a dark photo. */
.info-overlay__line :deep(.star-rating--readonly) {
	color: inherit;
}

.info-overlay__name {
	display: flex;
}

.info-overlay__head {
	overflow: hidden;
	min-width: 0;
	text-overflow: ellipsis;
	white-space: pre;
}

.info-overlay__tail {
	flex: none;
	white-space: pre;
}

/* The message pill of the loupe and the edit's chip lie along the photo's top edge on a phone. */
@media (max-width: 520px) {
	.info-overlay {
		inset-block-start: calc(var(--info-overlay-top, 0px) + 28px + 4 * var(--default-grid-baseline));
	}
}
</style>
