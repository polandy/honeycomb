<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import ActionIcon from './ActionIcon.vue'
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

const emit = defineEmits<{ download: [withSidecars: boolean] }>()
</script>

<template>
	<BusyButton v-if="props.busy" busy :busyLabel="preparingDownloadText()" />
	<NcActions
		v-else
		class="download-menu"
		forceMenu
		variant="secondary"
		:menuName="t('honeycomb', 'Download')"
		:ariaLabel="t('honeycomb', 'Download')"
		:disabled="props.disabled">
		<template #icon>
			<AppIcon name="download" />
		</template>
		<NcActionButton closeAfterClick @click="emit('download', false)">
			<template #icon>
				<ActionIcon name="download" />
			</template>
			{{ t('honeycomb', 'Download') }}
		</NcActionButton>
		<NcActionButton closeAfterClick @click="emit('download', true)">
			<template #icon>
				<ActionIcon name="download" />
			</template>
			{{ t('honeycomb', 'Download with sidecars') }}
		</NcActionButton>
	</NcActions>
</template>

<style scoped>
/* A phone keeps the icon only, as Tags does, and the hidden text names the button (GRID-003.20). */
@container action-bar (max-width: 480px) {
	.download-menu :deep(.button-vue__text) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
}
</style>
