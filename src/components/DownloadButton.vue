<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import { preparingDownloadText } from '../download/download-text.ts'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** Whether nothing is selected to download. */
	disabled: boolean
	/** Whether a download is being prepared, which shows the busy trigger (DOWNLOAD-001.15). */
	busy: boolean
}>()

const emit = defineEmits<{ download: [] }>()
</script>

<template>
	<BusyButton v-if="props.busy" busy :busyLabel="preparingDownloadText()" />
	<NcButton
		v-else
		class="download-button"
		variant="secondary"
		:disabled="props.disabled"
		@click="emit('download')">
		<template #icon>
			<AppIcon name="download" />
		</template>
		{{ t('honeycomb', 'Download') }}
	</NcButton>
</template>

<style scoped>
/* A phone keeps the icon only, as Tags does, and the hidden text names the button (GRID-003.20). */
@container action-bar (max-width: 480px) {
	.download-button {
		padding-inline: 0;
		min-width: 44px;
	}

	.download-button :deep(.button-vue__text) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
}
</style>
