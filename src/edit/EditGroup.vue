<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Registry } from '../logic/edit/registry.ts'
import type { EditSettings, GroupId, ParamSpec, SourceFacts } from '../logic/edit/schema.ts'

import { computed, useId } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import AppIcon from '../components/AppIcon.vue'
import DisclosurePanel from '../components/DisclosurePanel.vue'
import EditSelectRow from './EditSelectRow.vue'
import EditSlider from './EditSlider.vue'
import { neutralValue } from '../logic/edit/schema.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { CHANGE, GESTURE_END, GESTURE_START, isAsShot, isChanged, rowsOf, valueOf, whiteBalanceParams } from './edit-rows.ts'
import { laterLabel, paramLabel, profileNames, savingText, tabLabel, whiteBalanceNames } from './edit-text.ts'

const props = defineProps<{
	group: GroupId
	settings: EditSettings
	source: SourceFacts
	/** Whether the rows show; without a header they always do. */
	open: boolean
	/** Whether the group has a header that opens and closes it, as in the side panel. */
	collapsible: boolean
	/** Whether a save runs or the photo loads. */
	disabled: boolean
	/** Why nothing can change now, in the tooltips; a running save by default. */
	waitText?: string | undefined
	registry: Registry
}>()

const emit = defineEmits<{
	change: [id: string, value: number]
	gestureStart: []
	gestureEnd: []
	toggleGrayscale: []
	/** The header was pressed. */
	toggle: []
}>()

const id = useId()
const label = computed(() => tabLabel(props.group))
const changed = computed(() => isChanged(props.group, props.settings, props.source, props.registry))
const asShot = computed(() => isAsShot(props.settings, props.source, props.registry))
/** The rows, each with a key of its own. */
const rows = computed(() => rowsOf(props.group, props.settings, props.source, props.registry).map((row) => ({ row, key: 'spec' in row ? row.spec.id : 'id' in row ? row.id : row.type })))

/** Sets one parameter from a list as one gesture. */
function choose(spec: ParamSpec, value: number) {
	emit(GESTURE_START)
	emit(CHANGE, spec.id, value)
	emit(GESTURE_END)
}

/** As Shot, the only entry that can be chosen, sets Temp and Tint back as one gesture. */
function chooseAsShot() {
	emit(GESTURE_START)
	whiteBalanceParams(props.source.kind, props.registry).forEach((spec) => emit(CHANGE, spec.id, neutralValue(spec, props.source)))
	emit(GESTURE_END)
}

/** Keeps a press or Space from flipping the switch while a save runs. */
function guardSwitch(event: MouseEvent) {
	if (props.disabled) {
		event.preventDefault()
		event.stopPropagation()
	}
}
</script>

<template>
	<section class="edit-group" :aria-label="label">
		<button
			v-if="props.collapsible"
			type="button"
			class="edit-group__header"
			:aria-expanded="props.open ? 'true' : 'false'"
			:aria-controls="id"
			v-bind="tip(props.open ? t('honeycomb', 'Hide {group}', { group: label }) : t('honeycomb', 'Show {group}', { group: label }))"
			@click="emit('toggle')">
			{{ label }}
			<span class="edit-dot" :class="{ 'edit-dot--changed': changed }">
				<span v-if="changed" class="hidden-visually">{{ t('honeycomb', 'changed') }}</span>
			</span>
			<AppIcon class="edit-group__chevron" name="chevronRight" />
		</button>
		<component :is="props.collapsible ? DisclosurePanel : 'div'" :id="id" :open="props.collapsible ? props.open : undefined">
			<div class="edit-group__rows">
				<template v-for="{ row, key } in rows" :key="key">
					<EditSlider
						v-if="row.type === 'slider'"
						:spec="row.spec"
						:value="valueOf(row.spec, props.settings, props.source)"
						:neutral="neutralValue(row.spec, props.source)"
						:disabled="props.disabled"
						:waitText="props.waitText"
						@change="emit('change', row.spec.id, $event)"
						@gestureStart="emit('gestureStart')"
						@gestureEnd="emit('gestureEnd')" />
					<EditSelectRow
						v-else-if="row.type === 'profileList'"
						:label="paramLabel(row.spec)"
						:names="profileNames()"
						:value="valueOf(row.spec, props.settings, props.source)"
						:disabled="props.disabled"
						:waitText="props.waitText"
						@change="choose(row.spec, $event)" />
					<EditSelectRow
						v-else-if="row.type === 'whiteBalanceList'"
						:label="t('honeycomb', 'White balance')"
						:names="whiteBalanceNames(asShot)"
						:value="asShot ? 0 : 1"
						:disabled="props.disabled"
						:waitText="props.waitText"
						@change="chooseAsShot" />
					<div
						v-else-if="row.type === 'grayscaleSwitch'"
						class="edit-group__switch"
						:class="{ 'edit-group__switch--disabled': props.disabled }"
						v-bind="tip(props.disabled ? props.waitText ?? savingText() : t('honeycomb', 'Black and white'))"
						@click.capture="guardSwitch">
						<NcCheckboxRadioSwitch
							type="switch"
							:modelValue="props.settings.grayscale"
							:aria-disabled="props.disabled ? 'true' : undefined"
							@update:modelValue="emit('toggleGrayscale')">
							{{ t('honeycomb', 'Black and white') }}
						</NcCheckboxRadioSwitch>
					</div>
					<div
						v-else
						class="edit-group__later"
						role="button"
						tabindex="0"
						aria-disabled="true"
						v-bind="tip(t('honeycomb', '{setting} comes later', { setting: laterLabel(row.id) }))">
						<span class="edit-group__name">{{ laterLabel(row.id) }}</span>
						<span class="edit-group__chip">{{ t('honeycomb', 'Later') }}</span>
					</div>
				</template>
			</div>
		</component>
	</section>
</template>

<style scoped>
.edit-group .edit-group__header {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	width: 100%;
	min-height: calc(var(--default-grid-baseline) * 11);
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: var(--border-radius-element);
	background: transparent;
	color: var(--color-main-text);
	font-weight: bold;
	text-align: start;
	cursor: pointer;
}

.edit-group .edit-group__header:hover {
	background: var(--color-background-hover);
}

.edit-group .edit-group__header:focus-visible,
.edit-group__later:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.edit-group__chevron {
	margin-inline-start: auto;
	transform: rotate(90deg);
	transition: transform 150ms;
}

.edit-group__header[aria-expanded='true'] .edit-group__chevron {
	transform: rotate(-90deg);
}

.edit-group__rows {
	display: flex;
	flex-direction: column;
}

.edit-group__switch,
.edit-group__later {
	display: flex;
	align-items: center;
	min-height: calc(var(--default-grid-baseline) * 11);
	font-size: var(--font-size-small);
}

.edit-group__switch--disabled :deep(.checkbox-content__icon) {
	opacity: 0.5;
}

/* The word at the start and the switch at the end, as every row has its value. */
.edit-group__switch :deep(.checkbox-radio-switch),
.edit-group__switch :deep(.checkbox-content) {
	width: 100%;
	max-width: none;
}

.edit-group__switch :deep(.checkbox-content) {
	flex-direction: row-reverse;
	justify-content: space-between;
	min-height: calc(var(--default-grid-baseline) * 11);
	padding: 0;
	font-size: var(--font-size-small);
	font-weight: normal;
}

.edit-group__switch :deep(.checkbox-content .checkbox-content__icon.checkbox-radio-switch__icon) {
	margin: 0;
}

.edit-group__later {
	justify-content: space-between;
	border-radius: var(--border-radius-element);
	color: var(--color-text-maxcontrast);
	cursor: default;
}

.edit-group__chip {
	padding-inline: calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
}

@media (prefers-reduced-motion: reduce) {
	.edit-group__chevron {
		transition: none;
	}
}
</style>
