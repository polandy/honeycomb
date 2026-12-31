<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { computed } from 'vue'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The count of flag saves and sidecar writes still open. */
	pending: number
	/** Whether the last write that answered was taken back. */
	notSaved: boolean
	/** Shows the word, "Saved" once settled, where the icon alone would stand (LOUPE-001.40). */
	word?: boolean
}>(), { word: false })

const settled = computed(() => props.pending === 0)
const failed = computed(() => settled.value && props.notSaved)
const text = computed(() => (!settled.value ? t('honeycomb', 'Saving…') : failed.value ? t('honeycomb', 'Not saved') : (props.word ? t('honeycomb', 'Saved') : t('honeycomb', 'All saved'))))
/** The widest of these keeps its room, so a save moves nothing beside the state. */
const rooms = [t('honeycomb', 'Saving…'), t('honeycomb', 'All saved'), t('honeycomb', 'Not saved')]
/** The size of the other icons, so the busy one takes no other room. */
const ICON_SIZE = 20
</script>

<template>
	<span
		class="save-state"
		:class="{ 'save-state--failed': failed, 'save-state--word': props.word }"
		role="status"
		aria-live="polite"
		:data-settled="settled ? 'true' : undefined"
		v-bind="tip(text)">
		<NcLoadingIcon v-if="!settled" :size="ICON_SIZE" />
		<AppIcon v-else :name="failed ? 'info' : 'check'" />
		<span class="save-state__text">{{ text }}<span
			v-for="room in rooms"
			:key="room"
			class="save-state__room"
			aria-hidden="true"
			:data-room="room" /></span>
	</span>
</template>

<style scoped>
.save-state {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: var(--default-grid-baseline);
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
}

/* Drawn, so the text is not there twice; it takes width but no line. */
.save-state__room {
	display: block;
	height: 0;
	overflow: hidden;
	visibility: hidden;
}

.save-state__room::after {
	content: attr(data-room);
}

/* A phone's status line has no room to spare; there the state keeps to the line's end. */
.save-state--word .save-state__room {
	display: none;
}

.save-state--failed {
	color: var(--color-warning-text);
}

/* Below a wide desktop it shows the icon only; the text stays its accessible name. */
@media (max-width: 1199px) {
	.save-state__text {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
}

.save-state--word .save-state__text {
	position: static;
	width: auto;
	height: auto;
	overflow: visible;
	clip-path: none;
}
</style>
