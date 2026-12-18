<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PathBreakpoint } from '../logic/folder-pairs.ts'

import { computed } from 'vue'
import { PATH_BUDGET, shortenPath } from '../logic/folder-pairs.ts'
import { usePathBudget } from '../shared/path-breakpoint.ts'

const props = defineProps<{
	/** The whole path; it stays in the title and in the text a screen reader reads. */
	path: string
	/** Forces a width class; the window sets it otherwise. */
	breakpoint?: PathBreakpoint | undefined
}>()

const windowBudget = usePathBudget()
const shown = computed(() => shortenPath(props.path, props.breakpoint === undefined ? windowBudget.value : PATH_BUDGET[props.breakpoint]))
</script>

<template>
	<span class="path-text" :title="props.path">
		<span data-path-shown aria-hidden="true">{{ shown }}</span>
		<span data-path-full class="hidden-visually">{{ props.path }}</span>
	</span>
</template>

<style scoped>
.path-text {
	min-width: 0;
	overflow-wrap: anywhere;
}
</style>
