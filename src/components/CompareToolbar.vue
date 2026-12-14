<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CompareMode } from '../logic/compare-pair.ts'
import type { JumpKind } from '../logic/face-jump.ts'
import type { IconName } from './AppIcon.vue'

import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActionCaption from '@nextcloud/vue/components/NcActionCaption'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionText from '@nextcloud/vue/components/NcActionText'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'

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
	/** The zoom step button's text: "Fit", "100 %", "200 %" or the level between steps. */
	zoomStep: string
	toggles: ToolbarToggles
	/** The letter Blink's Show button brings up. */
	other: 'A' | 'B'
	/** The view's title and where it came from, the head of More. */
	title: string
	origin: string
	/** Why Face and Eyes are disabled, or null when they can jump. */
	noFaces: string | null
}>()

const emit = defineEmits<{
	close: []
	mode: [mode: CompareMode]
	flip: []
	zoomStep: []
	toggle: [toggle: keyof ToolbarToggles]
	help: []
	jump: [kind: JumpKind]
}>()

const MODES: readonly { mode: CompareMode, label: string, key: string, icon: IconName }[] = [
	{ mode: 'side', label: t('honeycomb', 'Side by side'), key: 'Esc', icon: 'compare' },
	{ mode: 'blink', label: t('honeycomb', 'Blink'), key: 'Space', icon: 'blink' },
	{ mode: 'wipe', label: t('honeycomb', 'Wipe'), key: 'V', icon: 'wipe' },
]
const TOOLS: readonly { toggle: keyof ToolbarToggles, label: string, key: string }[] = [
	{ toggle: 'histogram', label: t('honeycomb', 'Histogram'), key: 'H' },
	{ toggle: 'clipping', label: t('honeycomb', 'Clipping'), key: 'C' },
	{ toggle: 'peaking', label: t('honeycomb', 'Peaking'), key: 'Shift F' },
]
const MORE_TOOLS: readonly { toggle: keyof ToolbarToggles, label: string, key: string }[] = [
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
		<NcButton
			variant="tertiary"
			:aria-label="t('honeycomb', 'Close')"
			:title="t('honeycomb', 'Close (Esc)')"
			@click="emit('close')">
			<template #icon>
				<AppIcon name="close" />
			</template>
		</NcButton>
		<div class="compare-two__group" role="group" :aria-label="t('honeycomb', 'View')">
			<NcButton
				v-for="each in MODES"
				:key="each.mode"
				variant="tertiary"
				:title="`${each.label} (${each.key})`"
				:pressed="props.mode === each.mode"
				@update:pressed="emit('mode', each.mode)">
				<template #icon>
					<AppIcon :name="each.icon" />
				</template>
				<span class="compare-two__label">{{ each.label }}</span>
			</NcButton>
			<NcButton v-if="props.mode === 'blink'" variant="secondary" @click="emit('flip')">
				{{ t('honeycomb', 'Show {side}', { side: props.other }) }}
			</NcButton>
		</div>
		<NcButton
			class="compare-two__zoom-step"
			variant="tertiary"
			:title="t('honeycomb', 'Zoom step: Fit, 100 %, 200 % (Z)')"
			@click="emit('zoomStep')">
			{{ props.zoomStep }}
		</NcButton>
		<NcButton
			variant="tertiary"
			:title="t('honeycomb', 'Link zoom and pan (L)')"
			:pressed="props.toggles.linked"
			@update:pressed="emit('toggle', 'linked')">
			<template #icon>
				<AppIcon name="link" />
			</template>
			<span class="compare-two__label">{{ props.toggles.linked ? t('honeycomb', 'Linked') : t('honeycomb', 'Unlinked') }}</span>
		</NcButton>
		<NcActions class="compare-two__more" forceMenu :ariaLabel="t('honeycomb', 'More')">
			<template #icon>
				<AppIcon name="more" />
			</template>
			<NcActionCaption :name="props.title" />
			<NcActionText class="compare-two__origin">
				{{ props.origin }}
			</NcActionText>
			<NcActionButton closeAfterClick @click="emit('help')">
				{{ t('honeycomb', 'Keyboard shortcuts') }}
			</NcActionButton>
			<NcActionButton
				v-for="each in TOOLS"
				:key="each.toggle"
				type="checkbox"
				:modelValue="props.toggles[each.toggle]"
				:title="`${each.label} (${each.key})`"
				@click="emit('toggle', each.toggle)">
				{{ each.label }}
			</NcActionButton>
			<NcActionButton
				type="checkbox"
				:modelValue="props.toggles.hint"
				:title="t('honeycomb', 'Say which photo is sharper')"
				@click="emit('toggle', 'hint')">
				{{ t('honeycomb', 'Sharper hint') }}
			</NcActionButton>
			<NcActionButton
				v-for="each in MORE_TOOLS"
				:key="each.toggle"
				type="checkbox"
				:modelValue="props.toggles[each.toggle]"
				:title="`${each.label} (${each.key})`"
				@click="emit('toggle', each.toggle)">
				{{ each.label }}
			</NcActionButton>
			<NcActionButton
				v-for="each in JUMPS"
				:key="each.kind"
				closeAfterClick
				:title="props.noFaces ?? each.title"
				:disabled="props.noFaces !== null"
				@click="emit('jump', each.kind)">
				{{ each.label }}
			</NcActionButton>
		</NcActions>
	</div>
</template>

<style scoped>
.compare-two__toolbar {
	display: flex;
	flex-shrink: 0;
	gap: 4px;
	align-items: center;
	min-height: var(--default-clickable-area);
}

.compare-two__group {
	display: flex;
	gap: 2px;
	align-items: center;
}

.compare-two__more {
	margin-inline-start: auto;
}

.compare-two__zoom-step {
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

/* On a narrow stage the labels stay for assistive technology, the icons show. */
:global(.compare-two--compact) .compare-two__label {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}
</style>
