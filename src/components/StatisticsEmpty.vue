<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

defineProps<{ foldersUrl: string }>()

/** Three cells of a honeycomb, drawn only for the eye. */
const HEXES = '⬡⬢⬡'
</script>

<template>
	<section class="statistics-empty" :aria-label="t('honeycomb', 'Nothing counted yet')">
		<span class="statistics-empty__hexes" aria-hidden="true">{{ HEXES }}</span>
		<h3>{{ t('honeycomb', 'Nothing counted yet') }}</h3>
		<p>{{ t('honeycomb', 'Cull a folder and the numbers show here.') }}</p>
		<NcButton variant="primary" :href="foldersUrl" v-bind="tip(t('honeycomb', 'Open Folders'), undefined, true)">
			{{ t('honeycomb', 'Open Folders') }}
		</NcButton>
	</section>
</template>

<style scoped>
.statistics-empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(6 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
	border-radius: var(--border-radius-large);
	background: var(--color-background-hover);
	text-align: center;
}

.statistics-empty h3,
.statistics-empty p {
	margin: 0;
}

.statistics-empty__hexes {
	font-size: 40px;
	line-height: 1;
	color: var(--color-primary-element);
}
</style>
