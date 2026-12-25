<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderSet } from '../logic/folder-set.ts'
import type { SidecarFlow } from '../sidecars/sidecar-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from './ModalPanel.vue'
import { folderLabel } from '../logic/cull.ts'
import { splitFolder } from '../logic/file-name.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { sidecarFailureReason } from '../sidecars/sidecar-text.ts'

const props = defineProps<{
	flow: SidecarFlow
	folderSet: FolderSet
	/** Where the dialogs open: the loupe while it is open, the body otherwise. */
	container?: string | undefined
	/** Whether another first-use dialog is open, so the setup note waits for it to close. */
	held?: boolean
}>()

const report = computed(() => props.flow.report.value)

/** A sidecar's path as the grid names its folder. */
function shownPath(path: string): string {
	const { parent, name } = splitFolder(path)
	return `${folderLabel(parent, props.folderSet)}/${name}`
}
</script>

<template>
	<ModalPanel
		v-if="props.flow.setup.value && !props.held"
		:title="t('honeycomb', 'digiKam needs two settings')"
		:container="props.container"
		@close="props.flow.closeSetup">
		<p>
			{{ t('honeycomb', 'honeycomb has written its first XMP sidecar. digiKam only sees the changes of honeycomb, and honeycomb only sees the changes of digiKam, with both of these switched on in digiKam (Settings › Configure digiKam › Metadata › Sidecars):') }}
		</p>
		<ol>
			<li>{{ t('honeycomb', 'Read from sidecar files') }}</li>
			<li>{{ t('honeycomb', 'Write to XMP sidecar only (not into the photo)') }}</li>
		</ol>
		<p class="sidecar-dialogs__reason">
			{{ t('honeycomb', 'By default digiKam writes into the JPEG and ignores sidecars. This note appears once.') }}
		</p>
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Got it'))" @click="props.flow.closeSetup">
				{{ t('honeycomb', 'Got it') }}
			</NcButton>
		</template>
	</ModalPanel>
	<ModalPanel
		v-if="report !== null"
		:title="t('honeycomb', 'Some sidecars could not be written')"
		:container="props.container"
		@close="props.flow.close">
		<ul class="sidecar-dialogs__list">
			<li v-for="failure in report" :key="failure.path">
				<span class="sidecar-dialogs__path">{{ shownPath(failure.path) }}</span>
				<span class="sidecar-dialogs__reason">{{ sidecarFailureReason(failure.reason) }}</span>
			</li>
		</ul>
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="props.flow.close">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.sidecar-dialogs__reason {
	color: var(--color-text-maxcontrast);
}

.sidecar-dialogs__list {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	padding: 0;
	list-style: none;
}

.sidecar-dialogs__list li {
	display: flex;
	flex-direction: column;
}

.sidecar-dialogs__path {
	overflow-wrap: anywhere;
}
</style>
