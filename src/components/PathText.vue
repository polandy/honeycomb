<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import { shortenPath } from '../logic/folder-pairs.ts'
import { usePathBudget } from '../shared/path-breakpoint.ts'

const props = defineProps<{
	/** The whole path; it stays in the title and in the text a screen reader reads. */
	path: string
	/** The text to show instead of the path cut to the budget. */
	shown?: string | undefined
}>()

const budget = usePathBudget()
const text = computed(() => props.shown ?? shortenPath(props.path, budget.value))
/** The text cut after each slash, where a line may break. */
const parts = computed(() => text.value.split(/(?<=\/)/))
</script>

<template>
	<span class="path-text" :title="props.path">
		<span data-path-shown aria-hidden="true"><template v-for="(part, index) in parts" :key="index"><wbr v-if="index > 0">{{ part }}</template></span>
		<span data-path-full class="hidden-visually">{{ props.path }}</span>
	</span>
</template>

<style scoped>
.path-text {
	min-width: 0;
	overflow-wrap: anywhere;
}
</style>
