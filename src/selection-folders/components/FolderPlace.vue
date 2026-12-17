<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import { cutMiddle } from '../../logic/context-line.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { folderPlace } from '../folder-place.ts'

const props = defineProps<{
	/** The folder's path from the user root. */
	path: string
}>()

const place = computed(() => folderPlace(props.path))
const parentCut = computed(() => cutMiddle(place.value.parent))
</script>

<template>
	<span class="folder-place" v-bind="tip(place.full)">
		<template v-if="place.parent !== ''">
			<span class="folder-place__parent"><span class="folder-place__head">{{ parentCut.head }}</span><span class="folder-place__tail">{{ parentCut.tail }}</span></span>
			<span class="folder-place__separator"> / </span>
		</template>
		<span class="folder-place__name">{{ place.name }}</span>
	</span>
</template>

<style scoped>
.folder-place {
	display: inline-flex;
	min-width: 0;
	max-width: 100%;
	overflow: hidden;
	white-space: nowrap;
}

/* A checkbox label sets flex-shrink 0 on all it holds; the parent path must still shrink. */
.folder-place .folder-place__parent {
	display: inline-flex;
	flex-shrink: 1;
	min-width: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
}

.folder-place .folder-place__head,
.folder-place .folder-place__tail {
	flex: 0 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: pre;
}

.folder-place__separator {
	flex: none;
	white-space: pre;
	color: var(--color-text-maxcontrast);
}

.folder-place .folder-place__name {
	flex: 0 0 auto;
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
