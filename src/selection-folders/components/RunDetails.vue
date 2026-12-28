<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FooterRun } from '../footer-status.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from '../../components/ModalPanel.vue'
import { t } from '../../shared/l10n.ts'
import { tip } from '../../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The ended run whose left photos are listed. */
	run: FooterRun
}>()

const emit = defineEmits<{
	close: []
}>()
</script>

<template>
	<ModalPanel :title="props.run.text" @close="emit('close')">
		<ul class="run-details__list" data-left-photos>
			<li v-for="photo in props.run.left" :key="photo.path">
				<code translate="no">{{ photo.path }}</code>: {{ photo.reason }}
			</li>
		</ul>
		<template #actions>
			<NcButton v-bind="tip(t('honeycomb', 'Close'))" @click="emit('close')">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
			<NcButton
				v-for="action in props.run.actions"
				:key="action.label"
				variant="primary"
				v-bind="tip(action.label)"
				@click="emit('close'), action.run()">
				{{ action.label }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.run-details__list {
	padding-inline-start: calc(4 * var(--default-grid-baseline));
	list-style: disc;
	overflow-wrap: anywhere;
}
</style>
