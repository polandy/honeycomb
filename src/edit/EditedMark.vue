<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import EditGlyph from './EditGlyph.vue'
import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The filmstrip's size. */
	small?: boolean
}>()
</script>

<template>
	<span
		class="edited-mark"
		:class="{ 'edited-mark--small': props.small }"
		role="img"
		:aria-label="t('honeycomb', 'Edited')">
		<EditGlyph name="sliders" />
	</span>
</template>

<style scoped>
.edited-mark {
	--edited-mark-size: 22px;
	--edited-mark-glyph: 14px;
	display: flex;
	align-items: center;
	justify-content: center;
	width: var(--edited-mark-size);
	height: var(--edited-mark-size);
	border-radius: 50%;
	background: var(--honeycomb-photo-shade);
	color: #fff;
	pointer-events: none;
}

.edited-mark--small {
	--edited-mark-size: 16px;
	--edited-mark-glyph: 10px;
}

.edited-mark .edit-glyph {
	width: var(--edited-mark-glyph);
	height: var(--edited-mark-glyph);
}
</style>
