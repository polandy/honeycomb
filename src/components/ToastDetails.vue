<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DetailedToast } from '../shared/toast.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import ModalPanel from './ModalPanel.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	detailed: DetailedToast
}>()

const emit = defineEmits<{
	close: []
}>()
</script>

<template>
	<ModalPanel :title="props.detailed.message" @close="emit('close')">
		<ul class="toast-details__list">
			<li v-for="(detail, at) in props.detailed.details" :key="at">
				{{ detail }}
			</li>
		</ul>
		<template #actions>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Close'))" @click="emit('close')">
				{{ t('honeycomb', 'Close') }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.toast-details__list {
	padding-inline-start: calc(4 * var(--default-grid-baseline));
	list-style: disc;
	overflow-wrap: anywhere;
}
</style>
