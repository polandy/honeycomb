<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import { preparingDownloadText } from '../download/download-text.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Why there is nothing to download; null when there is. */
	blocked: string | null
	/** Whether a download is being prepared, which shows the busy trigger (DOWNLOAD-001.15). */
	busy: boolean
}>()

const emit = defineEmits<{ download: [] }>()
</script>

<template>
	<BusyButton
		v-if="props.busy"
		busy
		:busyLabel="preparingDownloadText()"
		v-bind="tip(preparingDownloadText())" />
	<NcButton
		v-else
		class="download-button"
		variant="secondary"
		v-bind="blockedTip(t('honeycomb', 'Download'), props.blocked, keyCap('download'))"
		@click="emit('download')">
		<template #icon>
			<AppIcon name="download" />
		</template>
		{{ t('honeycomb', 'Download') }}
	</NcButton>
</template>
