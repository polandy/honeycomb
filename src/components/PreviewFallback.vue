<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The picture's base name; null where the place around it names it already. */
	name?: string | null
	/** The shown member's file type, such as JPG. */
	type: string
	/** Only the glyph and the type, for a place too small for the words. */
	compact?: boolean
}>(), { name: null, compact: false })
</script>

<template>
	<span class="preview-fallback" :class="{ 'preview-fallback--compact': props.compact }">
		<AppIcon name="imageBroken" />
		<span v-if="props.name !== null" class="preview-fallback__name">{{ props.name }}</span>
		<span class="preview-fallback__type" translate="no">{{ props.type }}</span>
		<span v-if="!props.compact" class="preview-fallback__note">{{ t('honeycomb', 'No preview') }}</span>
	</span>
</template>

<style scoped>
.preview-fallback {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4px;
	padding: 8px;
	color: var(--color-text-maxcontrast);
	text-align: center;
}

.preview-fallback :deep(.app-icon) {
	width: 32px;
	height: 32px;
}

.preview-fallback__name {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12px;
}

.preview-fallback__type {
	padding: 0 4px;
	border: 1px solid currentcolor;
	border-radius: var(--border-radius-small, 4px);
	font-size: 11px;
	font-weight: bold;
}

.preview-fallback__note {
	font-size: 12px;
}

.preview-fallback--compact {
	justify-content: flex-start;
	gap: 0;
	padding: 2px 0 0;
}

.preview-fallback--compact :deep(.app-icon) {
	width: 12px;
	height: 12px;
}

.preview-fallback--compact .preview-fallback__type {
	font-size: 12px;
	line-height: 12px;
}
</style>
