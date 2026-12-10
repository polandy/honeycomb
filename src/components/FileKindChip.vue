<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FileKind, KindSlot } from '../logic/pair-badge.ts'

import { computed } from 'vue'
import { markerState } from '../logic/file-marker.ts'
import { markerTip } from '../shared/tooltip-flow.ts'
import { fileKindWords, markerWords } from './file-kind-words.ts'

const props = withDefaults(defineProps<{
	kind: FileKind
	/** Two small squares without text, for a filmstrip thumbnail (LOUPE-001.36). */
	mini?: boolean
	/** Names the kind itself where no label around it does (LOUPE-001.36). */
	labelled?: boolean
	/** Whether the Remove RAWs summary will trash this RAW (GRID-001.37). */
	queued?: boolean
}>(), { mini: false, labelled: false, queued: false })

const words = computed(() => fileKindWords(props.kind))
const state = computed(() => markerState(props.kind, props.queued))
/** The bubble's attributes; the filmstrip's squares have none (LOUPE-001.36). */
const bubble = computed(() => {
	const { title, sentence } = markerWords(state.value)
	return markerTip(title, sentence, state.value)
})

/** A slot's text, drawn by CSS so the tile's label alone names the kind: none when mini, a check on a kept RAW. */
const slotText = (slot: KindSlot, keepRaw: boolean) => props.mini ? '' : keepRaw ? `${slot.text} ✓` : slot.text
</script>

<template>
	<span
		class="file-kind-chip"
		:class="{ 'file-kind-chip--mini': props.mini, 'file-kind-chip--queued': props.queued }"
		v-bind="props.mini ? {} : bubble"
		:role="props.labelled ? 'img' : undefined"
		:aria-label="props.labelled ? words : undefined"
		:aria-hidden="props.labelled ? undefined : 'true'"
		@pointerdown.stop
		@click.stop>
		<span
			class="file-kind-chip__slot"
			:class="props.kind.raw.present ? ['file-kind-chip__slot--raw', { 'file-kind-chip__slot--keep-raw': props.kind.keepRaw }] : 'file-kind-chip__slot--missing'"
			:data-slot="slotText(props.kind.raw, props.kind.keepRaw)" />
		<span
			class="file-kind-chip__slot"
			:class="props.kind.rendered.present ? 'file-kind-chip__slot--rendered' : 'file-kind-chip__slot--missing'"
			:data-slot="slotText(props.kind.rendered, false)" />
	</span>
</template>

<style scoped>
/* The signed-off chip's fixed ink and paper, the same in both themes (GRID-001.33). */
.file-kind-chip {
	--file-kind-ink: #1b1b1b;
	--file-kind-paper: #fff;
	position: relative;
	display: inline-flex;
	border: 1px solid var(--file-kind-ink);
	border-radius: 6px;
	background-color: var(--file-kind-paper);
	font-size: 12px;
	font-weight: bold;
	line-height: 1.3;
	pointer-events: auto;
}

/* A 44 x 44 px tap target around the chip without growing it (GRID-001.39). */
.file-kind-chip::after {
	content: '';
	position: absolute;
	inset: -12px -8px;
}

.file-kind-chip__slot:first-child {
	border-radius: 5px 0 0 5px;
}

.file-kind-chip__slot:last-child {
	border-radius: 0 5px 5px 0;
}

.file-kind-chip__slot {
	min-width: 30px;
	padding: 2px 5px;
	text-align: center;
}

.file-kind-chip__slot::before {
	content: attr(data-slot);
}

.file-kind-chip__slot + .file-kind-chip__slot {
	border-inline-start: 1px solid var(--file-kind-ink);
}

.file-kind-chip__slot--raw {
	background-color: var(--file-kind-ink);
	color: var(--file-kind-paper);
}

.file-kind-chip__slot--rendered {
	background-color: var(--file-kind-paper);
	color: var(--file-kind-ink);
}

.file-kind-chip__slot--missing {
	background-color: #f0f0f0;
	color: #5e5e5e;
	font-weight: 500;
	text-decoration: line-through;
}

.file-kind-chip__slot--keep-raw {
	background-color: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

/* The filmstrip's two squares: filled for a present member, a dashed outline for a missing one. */
.file-kind-chip--mini {
	gap: 1px;
	border: 0;
	background-color: transparent;
	pointer-events: none;
}

.file-kind-chip--mini::after {
	content: none;
}

.file-kind-chip--mini .file-kind-chip__slot {
	box-sizing: border-box;
	width: 7px;
	min-width: 0;
	height: 7px;
	padding: 0;
	border: 1px solid var(--file-kind-ink);
	border-radius: 2px;
}

.file-kind-chip--mini .file-kind-chip__slot--missing {
	border-style: dashed;
	border-color: var(--file-kind-paper);
	background-color: transparent;
}
</style>
