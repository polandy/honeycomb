<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The text the results are for. */
	query: string
	/** Whether the run still goes on, shown as "…". */
	running: boolean
}>()

const emit = defineEmits<{
	back: []
}>()
</script>

<template>
	<NcButton
		class="search-back-chip"
		variant="secondary"
		v-bind="tip(props.running ? t('honeycomb', '← Results “{query}” …', { query: props.query }, undefined, PLAIN_TEXT) : t('honeycomb', '← Results “{query}”', { query: props.query }, undefined, PLAIN_TEXT))"
		@click="emit('back')">
		{{ props.running
			? t('honeycomb', '← Results “{query}” …', { query: props.query }, undefined, PLAIN_TEXT)
			: t('honeycomb', '← Results “{query}”', { query: props.query }, undefined, PLAIN_TEXT) }}
	</NcButton>
</template>

<style scoped>
.search-back-chip {
	flex-shrink: 0;
	border-radius: var(--border-radius-pill);
}
</style>
