<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Histogram } from '../logic/histogram.ts'

import { computed } from 'vue'
import { formatNumber, t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The luminance histogram of one photo's large preview. */
	histogram: Histogram
}>()

/** A share in percent to one decimal. */
const percent = (share: number) => formatNumber(Math.round(share * 10) / 10)

const clipped = computed(() => t('honeycomb', 'Highlights {highlights} % · shadows {shadows} %', { highlights: percent(props.histogram.highlights), shadows: percent(props.histogram.shadows) }))
</script>

<template>
	<figure class="compare-two__histogram">
		<div class="compare-two__bars" aria-hidden="true">
			<span
				v-for="(count, bin) in props.histogram.bins"
				:key="bin"
				class="compare-two__bar"
				:style="{ height: `${props.histogram.max === 0 ? 0 : count / props.histogram.max * 100}%` }" />
		</div>
		<figcaption>{{ clipped }}</figcaption>
	</figure>
</template>

<style scoped>
.compare-two__histogram {
	margin: 0;
	padding: 4px 6px;
	border-radius: var(--border-radius-element);
	background: color-mix(in srgb, var(--color-main-background) 85%, transparent);
	color: var(--color-main-text);
	font-size: var(--font-size-small, 13px);
	pointer-events: none;
}

.compare-two__bars {
	display: flex;
	align-items: flex-end;
	width: 160px;
	height: 48px;
}

.compare-two__bar {
	flex: 1;
	background: var(--color-text-maxcontrast);
}
</style>
