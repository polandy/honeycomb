<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ResumePosition } from '../logic/resume-position.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import { decidedText } from '../cull/decision-text.ts'
import { folderSetName } from '../folders/recent-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** The card of the folder set the user culled last, with its progress and *Continue* (FOLDERS-007.26). */
const props = defineProps<{ position: ResumePosition }>()

const emit = defineEmits<{ continue: [] }>()
</script>

<template>
	<section class="continue-card" :aria-label="t('honeycomb', 'Continue')">
		<div class="continue-card__text">
			<h2 class="continue-card__name" translate="no">
				{{ folderSetName(props.position.folderSet) }}
			</h2>
			<span class="continue-card__progress">{{ decidedText(props.position.decided, props.position.total) }}</span>
		</div>
		<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Continue'))" @click="emit('continue')">
			{{ t('honeycomb', 'Continue') }}
		</NcButton>
	</section>
</template>

<style scoped>
.continue-card {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(3 * var(--default-grid-baseline)) calc(3.5 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-container);
	background: var(--color-main-background);
}

.continue-card__text {
	display: grid;
	min-width: 0;
}

.continue-card__name {
	overflow: hidden;
	margin: 0;
	font-size: 18px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.continue-card__progress {
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}
</style>
