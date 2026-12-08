<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SearchScope } from '../search/search-flow.ts'

import { computed } from 'vue'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	scope: SearchScope
	/** The name of the folder selected in the tree, null without one. */
	folder: string | null
	/** Whether the field holds fewer than 2 characters. */
	short: boolean
}>()

const emit = defineEmits<{
	'update:scope': [scope: SearchScope]
}>()

const folderLabel = computed(() => (props.folder === null
	? t('honeycomb', 'This folder')
	: t('honeycomb', 'This folder: {name}', { name: props.folder }, undefined, PLAIN_TEXT)))

/** Switches the scope unless it is already chosen. */
function choose(scope: SearchScope) {
	if (scope !== props.scope) {
		emit('update:scope', scope)
	}
}
</script>

<template>
	<div class="search-strip">
		<div class="search-strip__scope" role="group" :aria-label="t('honeycomb', 'Search in')">
			<button
				type="button"
				class="search-strip__segment"
				:aria-pressed="props.scope === 'library'"
				@click="choose('library')">
				{{ t('honeycomb', 'Library') }}
			</button>
			<button
				type="button"
				class="search-strip__segment"
				:aria-pressed="props.scope === 'folder'"
				:aria-label="folderLabel"
				:disabled="props.folder === null"
				@click="choose('folder')">
				{{ t('honeycomb', 'This folder') }}
			</button>
		</div>
		<span class="search-strip__text">
			{{ props.short ? t('honeycomb', 'Type at least 2 characters') : t('honeycomb', 'Finds folders by name and photos by file name') }}
		</span>
	</div>
</template>

<style scoped>
.search-strip {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	padding: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	border-bottom: 1px solid var(--color-border);
}

.search-strip__scope {
	display: inline-flex;
	flex: none;
	overflow: hidden;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element);
}

.search-strip__segment {
	min-height: 28px;
	margin: 0;
	padding: 0 calc(3 * var(--default-grid-baseline));
	border: none;
	border-radius: 0;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 13px;
	cursor: pointer;
}

.search-strip__segment + .search-strip__segment {
	border-inline-start: 1px solid var(--color-border-maxcontrast);
}

.search-strip__segment[aria-pressed="true"] {
	background: var(--color-primary-element-light);
	box-shadow: inset 0 0 0 2px var(--color-primary-element);
	font-weight: 600;
}

.search-strip__segment:disabled {
	color: var(--color-text-maxcontrast);
	cursor: default;
}

.search-strip__segment:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.search-strip__text {
	min-width: 0;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}

@media (pointer: coarse) {
	.search-strip__segment {
		min-height: var(--default-clickable-area);
	}
}
</style>
