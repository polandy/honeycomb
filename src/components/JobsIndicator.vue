<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { JobKind, Jobs } from '../shared/jobs.ts'

import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcPopover from '@nextcloud/vue/components/NcPopover'
import JobList from './JobList.vue'
import { formatNumber, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The background jobs of the app shell (APP-001.34). */
	jobs: Jobs
	/** On a phone the rows show inline in the drawer, without a popover (APP-001.33). */
	narrow?: boolean
}>(), { narrow: false })

const emit = defineEmits<{
	/** Opens the view of the job of the kind. */
	open: [kind: JobKind]
}>()

const shown = ref(false)

/** Closes the popover and opens the job's view. */
function open(kind: JobKind) {
	shown.value = false
	emit('open', kind)
}
</script>

<template>
	<li v-if="props.jobs.rows.value.length > 0" class="jobs-indicator">
		<template v-if="props.narrow">
			<div class="jobs-indicator__head" data-jobs-trigger>
				<NcLoadingIcon v-if="props.jobs.running.value > 0" :size="20" />
				<span class="jobs-indicator__name">{{ t('honeycomb', 'Background jobs') }}</span>
				<span v-if="props.jobs.running.value > 0" class="jobs-indicator__count" data-jobs-count>{{ formatNumber(props.jobs.running.value) }}</span>
			</div>
			<JobList :jobs="props.jobs" @open="open" />
		</template>
		<NcPopover v-else v-model:shown="shown" placement="right-end">
			<template #trigger>
				<NcButton
					variant="tertiary"
					wide
					alignment="start"
					class="jobs-indicator__head"
					data-jobs-trigger
					v-bind="tip(t('honeycomb', 'Background jobs'))">
					<template #icon>
						<NcLoadingIcon v-if="props.jobs.running.value > 0" :size="20" />
					</template>
					<span class="jobs-indicator__name">{{ t('honeycomb', 'Background jobs') }}</span>
					<span v-if="props.jobs.running.value > 0" class="jobs-indicator__count" data-jobs-count>{{ formatNumber(props.jobs.running.value) }}</span>
				</NcButton>
			</template>
			<JobList :jobs="props.jobs" class="jobs-indicator__popover" @open="open" />
		</NcPopover>
	</li>
</template>

<style scoped>
.jobs-indicator {
	list-style: none;
}

.jobs-indicator__head {
	display: flex;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: 0 calc(2 * var(--default-grid-baseline));
	min-height: var(--default-clickable-area);
}

.jobs-indicator__name {
	flex: 1;
}

.jobs-indicator__count {
	min-width: 20px;
	padding: 0 var(--default-grid-baseline);
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-size: 12px;
	text-align: center;
}

.jobs-indicator__popover {
	width: min(360px, 90vw);
	padding: calc(2 * var(--default-grid-baseline));
}
</style>
