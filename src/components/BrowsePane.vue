<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { BrowseTreeFlow } from '../browse/browse-tree-flow.ts'

import BrowseTree from './BrowseTree.vue'

const props = defineProps<{
	flow: BrowseTreeFlow
}>()
</script>

<template>
	<div class="browse-pane">
		<BrowseTree
			v-if="props.flow.shown.value"
			:tree="props.flow.tree.value"
			:selected="props.flow.selected.value"
			:includeSubfolders="props.flow.includeSubfolders.value"
			@select="props.flow.select"
			@update:includeSubfolders="props.flow.setIncludeSubfolders"
			@hide="props.flow.toggle" />
		<!-- The grid's toolbar, grid and bands stack in a column beside the tree (BROWSE-001.1). -->
		<div class="browse-pane__main">
			<slot />
		</div>
	</div>
</template>

<style scoped>
.browse-pane {
	display: flex;
	flex: 1;
	min-height: 0;
}

.browse-pane__main {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
}
</style>
