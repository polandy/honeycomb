<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichCopyFlow } from '../immich/immich-copy-flow.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ImmichCopyConfirm from './ImmichCopyConfirm.vue'
import ImmichCopyDestination from './ImmichCopyDestination.vue'
import ImmichCopyNames from './ImmichCopyNames.vue'
import ModalPanel from './ModalPanel.vue'
import { n, t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: ImmichCopyFlow
}>()

const flow = props.flow
const phone = useMediaQuery('(max-width: 520px)')
const title = computed(() => n('honeycomb', 'Move {count} photo to Nextcloud', 'Move {count} photos to Nextcloud', flow.sources.value.sources.length, { count: flow.sources.value.sources.length }))
const STEPS = computed(() => [
	{ id: 'destination', label: t('honeycomb', '1 · Destination') },
	{ id: 'names', label: t('honeycomb', '2 · New names') },
	{ id: 'confirm', label: t('honeycomb', '3 · Copy') },
])
const copyLabel = computed(() => n('honeycomb', 'Copy {count} photo to Nextcloud', 'Copy {count} photos to Nextcloud', flow.counts.value.photos, { count: flow.counts.value.photos }))
/** Why *Next* waits on the destination (IMMICH-008.5). */
const why = computed(() => {
	switch (flow.waitsFor.value) {
		case 'pattern':
			return t('honeycomb', 'Fix the pattern first')
		case 'event':
			return t('honeycomb', 'Name the event, e.g. Zoo')
		case 'nothing':
			return t('honeycomb', 'No photo to copy')
		default:
			return ''
	}
})
</script>

<template>
	<ModalPanel
		v-if="flow.open.value"
		:title="title"
		:size="phone ? 'full' : 'large'"
		class="immich-copy"
		@close="flow.close()">
		<ol class="immich-copy__steps" :aria-label="t('honeycomb', 'Steps')">
			<li v-for="step in STEPS" :key="step.id" :aria-current="flow.step.value === step.id ? 'step' : undefined">
				{{ step.label }}
			</li>
			<li class="immich-copy__later" aria-disabled="true">
				{{ t('honeycomb', '4 · Remove from Immich') }} <small>{{ t('honeycomb', 'after the verify, confirmed separately') }}</small>
			</li>
		</ol>
		<p v-if="flow.failed.value" class="immich-copy__failed" role="alert">
			{{ t('honeycomb', 'Could not read the photos from Immich or the target folder. Close and try again.') }}
		</p>
		<ImmichCopyDestination v-if="flow.step.value === 'destination'" :flow="flow" />
		<ImmichCopyNames v-else-if="flow.step.value === 'names'" :flow="flow" />
		<ImmichCopyConfirm v-else :flow="flow" />
		<template #actions>
			<span v-if="flow.step.value === 'destination' && why !== ''" class="immich-copy__why">{{ why }}</span>
			<NcButton v-if="flow.step.value !== 'destination'" v-bind="tip(t('honeycomb', 'Back'))" @click="flow.back()">
				{{ t('honeycomb', 'Back') }}
			</NcButton>
			<NcButton v-bind="tip(t('honeycomb', 'Cancel'))" @click="flow.close()">
				{{ t('honeycomb', 'Cancel') }}
			</NcButton>
			<NcButton
				v-if="flow.step.value === 'destination'"
				variant="primary"
				v-bind="flow.checking.value ? blockedTip(t('honeycomb', 'Next: new names'), t('honeycomb', 'Checking the target…')) : blockedTip(t('honeycomb', 'Next: new names'), flow.waitsFor.value === null ? null : why || t('honeycomb', 'Still loading'))"
				@click="flow.toNames()">
				{{ flow.checking.value ? t('honeycomb', 'Checking the target…') : t('honeycomb', 'Next: new names') }}
			</NcButton>
			<NcButton
				v-else-if="flow.step.value === 'names'"
				variant="primary"
				v-bind="blockedTip(t('honeycomb', 'Next: confirm'), flow.writable.value ? null : t('honeycomb', 'You may not create files in this folder'))"
				@click="flow.toConfirm()">
				{{ t('honeycomb', 'Next: confirm') }}
			</NcButton>
			<NcButton
				v-else
				variant="primary"
				v-bind="blockedTip(copyLabel, flow.plan.value.length === 0 ? t('honeycomb', 'No photo to copy') : null)"
				@click="flow.copy()">
				{{ copyLabel }}
			</NcButton>
		</template>
	</ModalPanel>
</template>

<style scoped>
.immich-copy__steps {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: 0 0 calc(var(--default-grid-baseline) * 3);
	padding: 0;
	list-style: none;
	color: var(--color-text-maxcontrast);
}

.immich-copy__steps [aria-current='step'] {
	color: var(--color-main-text);
	font-weight: bold;
}

.immich-copy__later {
	opacity: 0.6;
}

.immich-copy__why {
	color: var(--color-text-maxcontrast);
}

.immich-copy__failed {
	color: var(--color-text-error, var(--color-error));
}
</style>
