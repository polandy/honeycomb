<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { withoutPhotosText } from '../folders/folders-text.ts'

const props = defineProps<{
	/** The folders that hold no photo and so have no card. */
	count: number
}>()
</script>

<template>
	<p v-if="props.count > 0" class="folders-screen__without-photos">
		{{ withoutPhotosText(props.count) }}
	</p>
</template>

<style scoped>
.folders-screen__without-photos {
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
