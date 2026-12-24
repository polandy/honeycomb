<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Registry } from '../logic/edit/registry.ts'
import type { EditSettings, GroupId, SourceFacts } from '../logic/edit/schema.ts'
import type { PanelTab } from './edit-rows.ts'

import { computed, ref, useId, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGroup from './EditGroup.vue'
import { registry as shipped } from '../logic/edit/registry.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { ROVING_ITEM, useRovingFocus } from '../shared/roving-focus.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { CROP_TAB, GROUPS, isChanged } from './edit-rows.ts'
import { savingText, tabLabel } from './edit-text.ts'

const props = withDefaults(defineProps<{
	settings: EditSettings
	source: SourceFacts
	/** A side panel with an accordion, or a bottom sheet with tabs. */
	layout: 'panel' | 'sheet'
	/** The open group: the selected tab of the sheet, the last one opened in the panel. */
	group: PanelTab
	/** Whether a save runs or the photo loads: values stay readable, no control changes one. */
	disabled?: boolean
	/** Why nothing can change now, in the tooltips; a running save by default. */
	waitText?: string | undefined
	/** The adjustments the rows are built from. */
	registry?: Registry
}>(), { disabled: false, waitText: undefined, registry: () => shipped })

const emit = defineEmits<{
	change: [id: string, value: number]
	gestureStart: []
	gestureEnd: []
	auto: []
	toggleGrayscale: []
	'update:group': [group: PanelTab]
}>()

const slots = defineSlots<{
	/** The crop tools; without them there is no Crop tab. */
	crop?: () => unknown
}>()

const SHEET = 'sheet'
const id = useId()
const roving = useRovingFocus()
/** The open groups of the accordion. */
const open = ref<ReadonlySet<PanelTab>>(new Set())
const tabs = computed<readonly PanelTab[]>(() => (slots.crop === undefined ? GROUPS : [...GROUPS, CROP_TAB]))
const isSheet = computed(() => props.layout === SHEET)
/** The tab that shows: the one asked for, or Light where there are no crop tools to show. */
const active = computed<PanelTab>(() => (props.group === CROP_TAB && slots.crop === undefined ? GROUPS[0]! : props.group))
const showsCrop = computed(() => active.value === CROP_TAB)
/** The groups the layout holds; the sheet has one. */
const shown = computed<readonly GroupId[]>(() => (isSheet.value && active.value !== CROP_TAB ? [active.value] : GROUPS))
/** The key map's entry of *Auto*. */
const AUTO_KEY = 'edit-auto'
const autoTip = computed(() => (props.disabled ? tip(props.waitText ?? savingText()) : tip(t('honeycomb', 'Set the Light and Colour sliders automatically'), keyCap(AUTO_KEY))))
/** Selects a tab; focus and a press both ask for it. */
function select(tab: PanelTab) {
	if (tab !== props.group) {
		emit('update:group', tab)
	}
}

/** Opens or closes a group of the accordion and leaves the others as they are. */
function toggle(tab: GroupId) {
	const next = new Set(open.value)
	if (next.delete(tab)) {
		open.value = next
		return
	}
	open.value = next.add(tab)
	select(tab)
}

watch([active, isSheet], () => {
	if (!isSheet.value) {
		open.value = new Set([...open.value, active.value])
	}
}, { immediate: true })
</script>

<template>
	<section class="edit-panel" :class="`edit-panel--${props.layout}`" :aria-label="t('honeycomb', 'Edit')">
		<div class="edit-panel__bar">
			<h2 v-if="!isSheet" class="edit-panel__title">
				{{ showsCrop ? tabLabel(CROP_TAB) : t('honeycomb', 'Edit') }}
			</h2>
			<NcButton
				v-if="isSheet || !showsCrop"
				class="edit-panel__auto"
				variant="tertiary"
				:aria-disabled="props.disabled ? 'true' : undefined"
				v-bind="autoTip"
				@click="props.disabled || emit('auto')">
				<template #icon>
					<!-- The mockup's wand (docs/dev/mockup/minimal-edit/index.html, i-wand). -->
					<svg class="edit-panel__wand" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M5 19L15 9M14 3v3M20 9h-3M18.5 4.5l-1.5 1.5M19 15v2M8 5v2" />
					</svg>
				</template>
				{{ t('honeycomb', 'Auto') }}
			</NcButton>
			<div
				v-if="isSheet"
				class="edit-panel__tabs"
				role="tablist"
				:aria-label="t('honeycomb', 'Edit')"
				@keydown="roving.onKeydown">
				<NcButton
					v-for="tab in tabs"
					:id="`${id}-${tab}`"
					:key="tab"
					class="edit-panel__tab"
					role="tab"
					:variant="tab === active ? 'secondary' : 'tertiary'"
					:aria-selected="tab === active ? 'true' : 'false'"
					:aria-controls="`${id}-pane`"
					:tabindex="tab === active ? 0 : -1"
					v-bind="{ [ROVING_ITEM]: '', ...tip(tabLabel(tab)) }"
					@focus="select(tab)"
					@click="select(tab)">
					{{ tabLabel(tab) }}
					<span class="edit-dot" :class="{ 'edit-dot--changed': isChanged(tab, props.settings, props.source, props.registry) }">
						<span v-if="isChanged(tab, props.settings, props.source, props.registry)" class="hidden-visually">{{ t('honeycomb', 'changed') }}</span>
					</span>
				</NcButton>
			</div>
		</div>
		<div
			:id="`${id}-pane`"
			:key="isSheet ? active : props.layout"
			class="edit-panel__body"
			:role="isSheet ? 'tabpanel' : undefined"
			:aria-labelledby="isSheet ? `${id}-${active}` : undefined">
			<slot v-if="showsCrop" name="crop" />
			<template v-else>
				<EditGroup
					v-for="each in shown"
					:key="each"
					class="edit-panel__group"
					:group="each"
					:settings="props.settings"
					:source="props.source"
					:open="isSheet || open.has(each)"
					:collapsible="!isSheet"
					:disabled="props.disabled"
					:waitText="props.waitText"
					:registry="props.registry"
					@change="(param, value) => emit('change', param, value)"
					@gestureStart="emit('gestureStart')"
					@gestureEnd="emit('gestureEnd')"
					@toggleGrayscale="emit('toggleGrayscale')"
					@toggle="toggle(each)" />
			</template>
		</div>
	</section>
</template>

<style scoped>
.edit-panel {
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	min-height: 0;
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.edit-panel--panel {
	width: 340px;
	height: 100%;
	border-inline-start: 1px solid var(--color-border);
}

/* One height for every group, so the photo above never moves (EDIT-004.3). */
.edit-panel--sheet {
	width: 100%;
	height: calc(232px + env(safe-area-inset-bottom));
	padding-bottom: env(safe-area-inset-bottom);
	border-top: 1px solid var(--color-border);
}

.edit-panel__bar {
	display: flex;
	flex: none;
	align-items: center;
	gap: var(--default-grid-baseline);
}

.edit-panel--panel .edit-panel__bar {
	justify-content: space-between;
	min-height: var(--default-clickable-area);
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 4) calc(var(--default-grid-baseline) * 2);
}

.edit-panel--sheet .edit-panel__bar {
	padding: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 2);
	overflow-x: auto;
	scrollbar-width: none;
}

.edit-panel__title {
	margin: 0;
	font-size: calc(var(--default-font-size) * 1.2);
	font-weight: bold;
}

.edit-panel .edit-panel__auto {
	flex: none;
	border: 1px solid var(--color-border-maxcontrast);
}

.edit-panel--sheet .edit-panel__auto :deep(.button-vue__icon) {
	width: calc(var(--default-grid-baseline) * 8);
	min-width: 0;
}

.edit-panel__auto[aria-disabled='true'] {
	opacity: 0.5;
}

.edit-panel__wand {
	width: 20px;
	height: 20px;
	fill: none;
	stroke: currentColor;
	stroke-linecap: round;
	stroke-linejoin: round;
	stroke-width: 2;
}

.edit-panel__tabs {
	display: flex;
	flex: 1 0 auto;
	gap: var(--default-grid-baseline);
}

/* Small enough that every tab fits a phone of 427 px. */
.edit-panel .edit-panel__tab {
	flex: 1 0 auto;
	padding-inline: var(--default-grid-baseline);
	font-size: var(--font-size-small);
	font-weight: normal;
}

.edit-panel--sheet .edit-panel__auto {
	padding-inline: 0 calc(var(--default-grid-baseline) * 2);
	font-size: var(--font-size-small);
	font-weight: normal;
}

.edit-panel__body {
	flex: 1;
	min-height: 0;
	padding-inline: calc(var(--default-grid-baseline) * 4);
	overflow: hidden auto;
	overscroll-behavior: contain;
}

.edit-panel--panel .edit-panel__group {
	border-top: 1px solid var(--color-border);
}

/* The dot keeps its room while it does not show, so a change moves nothing. */
.edit-panel :deep(.edit-dot) {
	display: inline-block;
	width: calc(var(--default-grid-baseline) * 1.5);
	height: calc(var(--default-grid-baseline) * 1.5);
	border-radius: 50%;
	vertical-align: middle;
}

.edit-panel :deep(.edit-dot--changed) {
	background: var(--color-primary-element-light-text);
}
</style>
