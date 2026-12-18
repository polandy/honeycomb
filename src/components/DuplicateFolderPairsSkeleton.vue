<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { t } from '../shared/l10n.ts'

const ROWS = 4
</script>

<template>
	<div data-folder-pairs-skeleton class="pairs-skeleton" aria-busy="true">
		<p class="hidden-visually" role="status">
			{{ t('honeycomb', 'Loading folder pairs…') }}
		</p>
		<div
			v-for="row in ROWS"
			:key="row"
			class="pairs-skeleton__row skeleton-tile"
			aria-hidden="true" />
	</div>
</template>

<style src="../grid/skeleton-tile.css" />

<style scoped>
.pairs-skeleton {
	display: flex;
	flex-direction: column;
	gap: var(--default-grid-baseline);
}

.pairs-skeleton__row {
	height: calc(2 * var(--default-clickable-area));
	border-radius: var(--border-radius-large);
}
</style>
