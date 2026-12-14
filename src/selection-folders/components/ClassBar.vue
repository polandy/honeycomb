<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ClassCounts } from '../copy-class.ts'

import { computed } from 'vue'
import { COPY_CLASSES } from '../copy-class.ts'
import { legendText } from '../selection-folders-text.ts'

const props = defineProps<{
	counts: ClassCounts
}>()

/** The classes with a copy, in the bar order; a class without one has no segment (SELFOLDERS-003.2). */
const segments = computed(() => COPY_CLASSES.filter((copyClass) => props.counts[copyClass] > 0).map((copyClass) => ({ copyClass, count: props.counts[copyClass] })))
</script>

<template>
	<div class="class-bar">
		<div class="class-bar__bar" aria-hidden="true">
			<span
				v-for="segment in segments"
				:key="segment.copyClass"
				:class="`class-bar__segment class-bar__segment--${segment.copyClass}`"
				:style="{ flexGrow: segment.count }"
				:data-class="segment.copyClass" />
		</div>
		<p class="class-bar__legend">
			{{ legendText(props.counts) }}
		</p>
	</div>
</template>

<style scoped>
.class-bar__bar {
	display: flex;
	gap: 2px;
	height: 8px;
	border-radius: var(--border-radius-small, 4px);
	overflow: hidden;
	background: var(--color-background-dark);
}

.class-bar__segment {
	flex-basis: 0;
	min-width: 2px;
}

.class-bar__segment--identical {
	background: var(--color-success-text);
}

.class-bar__segment--re-encoded {
	background: var(--color-info-text);
}

.class-bar__segment--edited {
	background: var(--color-warning-text);
}

.class-bar__segment--dng-only {
	background: var(--color-main-text);
}

.class-bar__segment--no-original {
	background: var(--color-text-maxcontrast);
}

.class-bar__legend {
	margin: 4px 0 0;
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small, 13px);
}
</style>
