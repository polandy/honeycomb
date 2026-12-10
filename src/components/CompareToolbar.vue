<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CompareMode } from '../logic/compare-pair.ts'
import type { JumpKind } from '../logic/face-jump.ts'

import { shallowRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../shared/l10n.ts'

/** The zoom steps of the buttons, in device pixels per image pixel. */
export type ZoomStep = 'fit' | 1 | 2

/** Which of the toggles are on. */
export interface ToolbarToggles {
	readonly linked: boolean
	readonly histogram: boolean
	readonly clipping: boolean
	readonly peaking: boolean
	readonly hint: boolean
	readonly winner: boolean
	readonly info: boolean
}

const props = defineProps<{
	mode: CompareMode
	/** The zoom step the active photo is at, or null between steps. */
	zoom: ZoomStep | null
	/** The zoom chip: "Fit · 23 %" or "100 %". */
	zoomText: string
	toggles: ToolbarToggles
	/** The letter Blink's Show button brings up. */
	other: 'A' | 'B'
	/** On a narrow screen the overlays and Decide groups fold behind Tools. */
	compact: boolean
	/** Why Face and Eyes are disabled, or null when they can jump. */
	noFaces: string | null
}>()

const emit = defineEmits<{
	mode: [mode: CompareMode]
	flip: []
	zoom: [step: ZoomStep]
	toggle: [toggle: keyof ToolbarToggles]
	swap: []
	jump: [kind: JumpKind]
}>()

const toolsOpen = shallowRef(false)

const MODES: readonly { mode: CompareMode, label: string, key: string }[] = [
	{ mode: 'side', label: t('honeycomb', 'Side by side'), key: 'Esc' },
	{ mode: 'blink', label: t('honeycomb', 'Blink'), key: 'Space' },
	{ mode: 'wipe', label: t('honeycomb', 'Wipe'), key: 'V' },
]
const ZOOMS: readonly { step: ZoomStep, label: string }[] = [
	{ step: 'fit', label: t('honeycomb', 'Fit') },
	{ step: 1, label: t('honeycomb', '100 %') },
	{ step: 2, label: t('honeycomb', '200 %') },
]
const OVERLAYS: readonly { toggle: keyof ToolbarToggles, label: string, key: string }[] = [
	{ toggle: 'histogram', label: t('honeycomb', 'Histogram'), key: 'H' },
	{ toggle: 'clipping', label: t('honeycomb', 'Clipping'), key: 'C' },
	{ toggle: 'peaking', label: t('honeycomb', 'Peaking'), key: 'Shift F' },
	{ toggle: 'winner', label: t('honeycomb', 'Winner mode'), key: 'W' },
	{ toggle: 'info', label: t('honeycomb', 'Info'), key: 'I' },
]
const JUMPS: readonly { kind: JumpKind, label: string, title: string }[] = [
	{ kind: 'face', label: t('honeycomb', 'Face ▸'), title: t('honeycomb', 'Jump to the next face (J)') },
	{ kind: 'eyes', label: t('honeycomb', 'Eyes ▸'), title: t('honeycomb', 'Jump to the eyes (Shift J)') },
]
</script>

<template>
	<div class="compare-two__toolbar" role="toolbar" :aria-label="t('honeycomb', 'Compare tools')">
		<div class="compare-two__group" role="group" :aria-label="t('honeycomb', 'View')">
			<NcButton
				v-for="each in MODES"
				:key="each.mode"
				variant="tertiary"
				:title="`${each.label} (${each.key})`"
				:pressed="props.mode === each.mode"
				@update:pressed="emit('mode', each.mode)">
				{{ each.label }}
			</NcButton>
			<NcButton v-if="props.mode === 'blink'" variant="secondary" @click="emit('flip')">
				{{ t('honeycomb', 'Show {side}', { side: props.other }) }}
			</NcButton>
		</div>
		<div class="compare-two__group" role="group" :aria-label="t('honeycomb', 'Zoom')">
			<NcButton
				v-for="each in ZOOMS"
				:key="each.step"
				variant="tertiary"
				:pressed="props.zoom === each.step"
				@update:pressed="emit('zoom', each.step)">
				{{ each.label }}
			</NcButton>
			<span class="compare-two__zoom">{{ props.zoomText }}</span>
		</div>
		<div class="compare-two__group" role="group" :aria-label="t('honeycomb', 'Align')">
			<NcButton
				variant="tertiary"
				:title="t('honeycomb', 'Link zoom and pan (L)')"
				:pressed="props.toggles.linked"
				@update:pressed="emit('toggle', 'linked')">
				{{ props.toggles.linked ? t('honeycomb', 'Linked') : t('honeycomb', 'Unlinked') }}
			</NcButton>
			<NcButton variant="tertiary" :title="t('honeycomb', 'Swap sides (S)')" @click="emit('swap')">
				{{ t('honeycomb', 'Swap') }}
			</NcButton>
			<NcButton
				v-if="props.compact"
				variant="tertiary"
				:aria-expanded="toolsOpen"
				@click="toolsOpen = !toolsOpen">
				{{ t('honeycomb', 'Tools') }}
			</NcButton>
		</div>
		<div
			v-if="!props.compact || toolsOpen"
			class="compare-two__group"
			role="group"
			:aria-label="t('honeycomb', 'Overlays and decisions')">
			<NcButton
				v-for="each in OVERLAYS"
				:key="each.toggle"
				variant="tertiary"
				:title="`${each.label} (${each.key})`"
				:pressed="props.toggles[each.toggle]"
				@update:pressed="emit('toggle', each.toggle)">
				{{ each.label }}
			</NcButton>
			<NcButton
				variant="tertiary"
				:title="t('honeycomb', 'Say which photo is sharper')"
				:pressed="props.toggles.hint"
				@update:pressed="emit('toggle', 'hint')">
				{{ t('honeycomb', 'Sharper hint') }}
			</NcButton>
			<NcButton
				v-for="each in JUMPS"
				:key="each.kind"
				variant="tertiary"
				:title="props.noFaces ?? each.title"
				:disabled="props.noFaces !== null"
				@click="emit('jump', each.kind)">
				{{ each.label }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped>
.compare-two__toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 16px;
	align-items: center;
}

.compare-two__group {
	display: flex;
	flex-wrap: wrap;
	gap: 2px;
	align-items: center;
}

.compare-two__zoom {
	padding: 0 8px;
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
</style>
