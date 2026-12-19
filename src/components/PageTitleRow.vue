<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
const props = defineProps<{
	/** The id the page's region names itself by. */
	titleId?: string
	/** Whether the heading can take the focus by script, for a page that moves it there. */
	focusable?: boolean
}>()
</script>

<template>
	<div class="page-title-row">
		<h2 :id="props.titleId" :tabindex="props.focusable ? -1 : undefined" class="page-title-row__title">
			<slot />
		</h2>
		<span v-if="$slots.meta" class="page-title-row__meta">
			<slot name="meta" />
		</span>
		<div v-if="$slots.actions" class="page-title-row__actions">
			<slot name="actions" />
		</div>
	</div>
</template>
