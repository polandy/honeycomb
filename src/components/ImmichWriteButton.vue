<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { formatNumber, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** How many assets are pending; `null` while unknown (IMMICH-004.27). */
	pending: number | null
}>()

const emit = defineEmits<{
	open: []
}>()
</script>

<template>
	<NcButton
		variant="tertiary"
		:ariaLabel="props.pending ? t('honeycomb', 'Write to Immich: {count}', { count: formatNumber(props.pending) }, undefined, PLAIN_TEXT) : t('honeycomb', 'Write to Immich')"
		v-bind="blockedTip(t('honeycomb', 'Write to Immich'), props.pending === 0 ? t('honeycomb', 'Nothing to write') : null)"
		@click="emit('open')">
		<template #icon>
			<AppIcon name="upload" />
		</template>
		<span class="immich-toolbar__write-label">{{ t('honeycomb', 'Write to Immich') }}</span>
		<span v-if="props.pending" class="grid-toolbar__badge grid-toolbar__badge--pressed" aria-hidden="true">{{ formatNumber(props.pending) }}</span>
	</NcButton>
</template>

<style scoped src="./grid-toolbar.css" />
