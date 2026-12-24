<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGlyph from './EditGlyph.vue'
import { ENTER_KEY } from '../shared/dialog-keys.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Why neither can run now, null while they can. */
	waitText: string | null
	/** Whether the split view is on. */
	split: boolean
	/** In the tool rail, or in the corner of the photo on a narrow screen. */
	layout: 'rail' | 'stage'
}>()

const emit = defineEmits<{
	/** *Before* is pressed or let go. */
	hold: [down: boolean]
	/** Turns the split view on or off. */
	toggle: []
}>()

const HOLD_KEYS: ReadonlySet<string> = new Set([' ', ENTER_KEY])

const MOUSE = 'mouse'

/** The names of the two buttons. */
const beforeText = () => t('honeycomb', 'Before')
const splitText = () => t('honeycomb', 'Split view')
const release = () => emit('hold', false)

/** Holds *Before* while the pointer that pressed it is down, also when it leaves the button. */
function onPointerDown(event: PointerEvent) {
	if (props.waitText === null && (event.pointerType !== MOUSE || event.button === 0)) {
		if (event.currentTarget instanceof HTMLElement) {
			event.currentTarget.setPointerCapture?.(event.pointerId)
		}
		emit('hold', true)
	}
}

/** A held Space or Enter holds as a pointer does, and clicks nothing. */
function onKey(event: KeyboardEvent, isDown: boolean) {
	if (!HOLD_KEYS.has(event.key)) {
		return
	}
	event.preventDefault()
	if (!isDown) {
		release()
	} else if (!event.repeat && props.waitText === null) {
		emit('hold', true)
	}
}
</script>

<template>
	<div class="compare-buttons" :class="`compare-buttons--${props.layout}`">
		<NcButton
			class="compare-buttons__before"
			variant="tertiary"
			:aria-label="beforeText()"
			:aria-disabled="props.waitText === null ? undefined : 'true'"
			v-bind="tip(props.waitText ?? beforeText(), props.waitText === null ? keyCap('edit-before') : undefined, true)"
			@pointerdown="onPointerDown"
			@pointerup="release"
			@pointercancel="release"
			@lostpointercapture="release"
			@blur="release"
			@keydown="onKey($event, true)"
			@keyup="onKey($event, false)"
			@contextmenu.prevent>
			<template #icon>
				<EditGlyph name="before" />
			</template>
		</NcButton>
		<NcButton
			variant="tertiary"
			:aria-label="splitText()"
			:aria-pressed="props.split ? 'true' : 'false'"
			:aria-disabled="props.waitText === null ? undefined : 'true'"
			v-bind="tip(props.waitText ?? splitText())"
			@click="props.waitText === null && emit('toggle')">
			<template #icon>
				<EditGlyph name="split" />
			</template>
		</NcButton>
	</div>
</template>

<style scoped>
.compare-buttons {
	display: flex;
	gap: var(--default-grid-baseline);
}

.compare-buttons--rail {
	flex-direction: column;
}

.compare-buttons__before {
	touch-action: none;
	-webkit-user-select: none;
	user-select: none;
}

/* In the corner of the photo the icons carry their own shade, as every mark on a photo does. */
.compare-buttons--stage :deep(button) {
	background: var(--honeycomb-photo-shade);
	color: var(--honeycomb-stage-text);
}

.compare-buttons [aria-disabled='true'] {
	opacity: .5;
}

.compare-buttons :deep(button[aria-pressed='true']) {
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}
</style>
