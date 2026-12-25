<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { EditSettings, SourceFacts } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { CopySelection } from './edit-clipboard.ts'

import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from '../components/AppIcon.vue'
import ModalPanel from '../components/ModalPanel.vue'
import CopyGroup from './CopyGroup.vue'
import { COPY_GROUPS, count, groupState, preset, presetOf, toggle, toggleGroup } from '../logic/edit/copy-selection.ts'
import { normalOrientation } from '../logic/orientation.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { checkedText, confirmText, copySettingsText, groupLabel, leadText, nothingCheckedText, settingLabel, settingValue } from './copy-text.ts'
import { checkedCount } from './edit-clipboard.ts'

const props = withDefaults(defineProps<{
	/** The settings of the photo to copy from. */
	settings: EditSettings
	source: SourceFacts
	/** The photo's name. */
	name: string
	/** What is checked at first. */
	selection: CopySelection
	/** The oriented photo's size, for the crop's value; null while it is not known. */
	size?: Size | null
	/** The orientation the photo is shown in, for the values of *Rotate* and *Flip*. */
	orientation?: number
	/** Where the dialog opens. */
	container?: string | undefined
}>(), { size: null, orientation: normalOrientation, container: undefined })

const emit = defineEmits<{
	/** The confirmed selection. */
	copy: [selection: CopySelection]
	close: []
}>()

const COPY = 'copy'
const CUSTOM = 'custom'
const PRESETS = { all: () => t('honeycomb', 'All'), modified: () => t('honeycomb', 'Modified'), none: () => t('honeycomb', 'None') } as const
type Preset = keyof typeof PRESETS

const checked = shallowRef<CopySelection>(props.selection)
const openId = ref<string | null>(null)
const levels = useTemplateRef<HTMLElement>('copyLevels')
const groups = computed(() => COPY_GROUPS[props.source.kind])
const opened = computed(() => groups.value.find(({ id }) => id === openId.value) ?? null)
const total = computed(() => checkedCount(checked.value, props.source.kind))
const title = computed(() => (opened.value === null ? copySettingsText() : groupLabel(opened.value.id)))
const lead = computed(() => {
	if (opened.value === null) {
		return leadText(props.name)
	}
	const counted = count(checked.value, opened.value)
	return checkedText(counted.checked, counted.total)
})
const chosen = computed(() => presetOf(checked.value, props.settings, props.source) ?? CUSTOM)
const modified = computed(() => preset('modified', props.settings, props.source))

/** The groups' rows; one of a single setting has neither a count nor a chevron. */
const rows = computed(() => groups.value.map((group) => {
	const counted = count(checked.value, group)
	const single = group.settings.length === 1
	return { group, state: groupState(checked.value, group), opens: !single, detail: single ? '' : `${formatNumber(counted.checked)}/${formatNumber(counted.total)}` }
}))

/** The opened group's rows, each with its value on the photo; the group stays while its level slides away. */
const shownGroup = shallowRef(groups.value[0]!)
const settingRows = computed(() => shownGroup.value.settings.map((setting) => ({ ...setting, state: groupState(checked.value, { ...shownGroup.value, settings: [setting] }) })).map(({ id, state }) => ({
	id,
	label: settingLabel(id),
	state,
	value: settingValue(id, { settings: props.settings, source: props.source, size: props.size, orientation: props.orientation }),
	changed: modified.value.has(id),
})))

/** Checks what a preset names; *Custom* cannot be picked. */
function choose(name: string) {
	if (name in PRESETS) {
		checked.value = preset(name as Preset, props.settings, props.source) // cast: checked by the line above
	}
}

/** Hands the selection over, unless nothing is checked (EDIT-006.6). */
function confirm() {
	if (total.value > 0) {
		emit(COPY, checked.value)
	}
}

const focus = (selector: string) => levels.value?.querySelector<HTMLElement>(selector)?.focus()
const FIRST_ROW = '.copy-settings__groups [role="checkbox"]'

/** Opens the settings of a group and goes to the first. */
async function open(id: string) {
	openId.value = id
	shownGroup.value = opened.value!
	await nextTick()
	focus('.copy-settings__settings [role="checkbox"]')
}

/** Goes back to the groups, on the chevron it came from. */
async function back() {
	const id = openId.value
	openId.value = null
	await nextTick()
	focus(`[data-group="${id}"] .copy-group__open`)
}

/** Whether the person used the dialog yet; until then the focus belongs to the first row, wherever a closing menu or the focus trap puts it. */
let isUsed = false
/** From here on the focus is the person's. */
function used() {
	isUsed = true
}
/** Brings the focus back to the first row until then. */
function onFocusIn(event: FocusEvent) {
	const first = levels.value?.querySelector<HTMLElement>(FIRST_ROW)
	if (!isUsed && first && event.target !== first) {
		first.focus()
	}
}
onMounted(() => focus(FIRST_ROW))
</script>

<template>
	<ModalPanel
		class="copy-settings"
		:class="{ 'copy-settings--group': opened !== null }"
		size="normal"
		:title="title"
		:container="props.container"
		@close="emit('close')"
		@focusin="onFocusIn"
		@keydown.capture="used"
		@pointerdown.capture="used"
		@click.capture="used">
		<NcButton
			v-if="opened !== null"
			class="copy-settings__back"
			variant="tertiary"
			:aria-label="t('honeycomb', 'Back to all groups')"
			v-bind="tip(t('honeycomb', 'Back to all groups'))"
			@click="fireAndLog(back(), 'go back to the groups')">
			<template #icon>
				<AppIcon name="chevronLeft" />
			</template>
		</NcButton>
		<NcButton
			class="copy-settings__confirm"
			variant="primary"
			:aria-label="t('honeycomb', 'Copy the checked settings')"
			:aria-disabled="total === 0 ? 'true' : undefined"
			v-bind="total === 0 ? tip(nothingCheckedText()) : tip(confirmText(total), keyCap('edit-done'))"
			@click="confirm">
			<template #icon>
				<AppIcon name="check" />
			</template>
		</NcButton>
		<p class="copy-settings__lead">
			{{ lead }}
		</p>
		<div ref="copyLevels" class="copy-settings__levels">
			<div class="copy-settings__groups" :class="{ 'copy-settings__groups--behind': opened !== null }" :inert="opened !== null">
				<label class="copy-settings__select">
					<span>{{ t('honeycomb', 'Select') }}</span>
					<span class="copy-settings__menu"><select :value="chosen" v-bind="tip(t('honeycomb', 'Presets'))" @change="choose(($event.target as HTMLSelectElement).value)">
						<option :value="CUSTOM" disabled>{{ t('honeycomb', 'Custom') }}</option>
						<option v-for="(label, id) in PRESETS" :key="id" :value="id">{{ label() }}</option>
					</select><AppIcon name="chevronRight" /></span>
				</label>
				<CopyGroup
					v-for="{ group, state, opens, detail } in rows"
					:key="group.id"
					:data-group="group.id"
					:label="groupLabel(group.id)"
					:state="state"
					:detail="detail"
					:opens="opens"
					@toggle="checked = toggleGroup(checked, group)"
					@confirm="confirm"
					@open="fireAndLog(open(group.id), 'open a group of settings')" />
			</div>
			<Transition name="copy-settings-level">
				<div v-if="opened !== null" class="copy-settings__settings">
					<CopyGroup
						v-for="row in settingRows"
						:key="row.id"
						:label="row.label"
						:state="row.state"
						:detail="row.value"
						:changed="row.changed"
						@toggle="checked = toggle(checked, row.id)"
						@confirm="confirm" />
				</div>
			</Transition>
		</div>
	</ModalPanel>
</template>

<style scoped>
.copy-settings__back,
.copy-settings__confirm {
	position: absolute;
	z-index: 1;
	top: var(--default-grid-baseline);
}

.copy-settings__back {
	inset-inline-start: calc(var(--default-grid-baseline) * 3);
}

.copy-settings__confirm {
	inset-inline-end: calc(var(--default-grid-baseline) * 2);
	border-radius: 50%;
}

.copy-settings__confirm[aria-disabled='true'] {
	opacity: .5;
}

/* Two lines at every width, so the rows never move. */
.copy-settings__lead {
	box-sizing: border-box;
	min-height: calc(2em * 1.4);
	margin: 0 calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 2);
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
	line-height: 1.4;
	text-align: center;
	overflow-wrap: anywhere;
}

/* The groups give the box its height, the settings lie over them. */
.copy-settings__levels {
	position: relative;
	overflow: hidden;
}

.copy-settings__settings {
	position: absolute;
	inset: 0;
	background: var(--color-main-background);
}

.copy-settings__groups {
	transition: transform 220ms cubic-bezier(.2, 0, 0, 1), visibility 0s;
}

.copy-settings__groups--behind {
	visibility: hidden;
	transform: translateX(-30%);
	transition: transform 220ms cubic-bezier(.2, 0, 0, 1), visibility 0s linear 220ms;
}

.copy-settings-level-enter-active {
	transition: transform 220ms cubic-bezier(.2, 0, 0, 1);
}

.copy-settings-level-leave-active {
	transition: transform 180ms cubic-bezier(.3, 0, 1, 1);
}

.copy-settings-level-enter-from,
.copy-settings-level-leave-to {
	transform: translateX(100%);
}

.copy-settings__select {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 3);
	min-height: calc(var(--default-grid-baseline) * 12);
	padding: 0 calc(var(--default-grid-baseline) * 2);
	border-bottom: 1px solid var(--color-border);
}

.copy-settings__menu {
	position: relative;
}

/* Nextcloud's own arrow follows the page's theme, not the dark stage. */
.copy-settings__menu select {
	min-width: calc(var(--default-grid-baseline) * 24);
	min-height: var(--default-clickable-area);
	margin: 0;
	padding-inline-end: calc(var(--default-grid-baseline) * 8);
	background-image: none;
	appearance: none;
}

.copy-settings__menu :deep(svg) {
	position: absolute;
	inset-block: 0;
	inset-inline-end: calc(var(--default-grid-baseline) * 2);
	width: 16px;
	height: 16px;
	margin-block: auto;
	pointer-events: none;
	transform: rotate(90deg);
}

@media (prefers-reduced-motion: reduce) {
	.copy-settings__groups,
	.copy-settings__groups--behind,
	.copy-settings-level-enter-active,
	.copy-settings-level-leave-active {
		transition: none;
	}
}
</style>

<style>
/* Unscoped: NcModal teleports the panel; its close button stands left, as the confirm button takes the right corner. */
.copy-settings.modal-mask .modal-container {
	position: relative;
	width: 400px;
}

.copy-settings.modal-mask .modal-container__close {
	inset-inline: calc(var(--default-grid-baseline) * 3) auto;
}

.copy-settings--group.modal-mask .modal-container__close {
	visibility: hidden;
}

/* The content scrolls, so nothing here cuts off the confirm button above it. */
.copy-settings.modal-mask .dialog,
.copy-settings.modal-mask .dialog__wrapper {
	min-height: 0;
	overflow: visible;
}

.copy-settings.modal-mask .dialog__name {
	margin-block-end: var(--default-grid-baseline);
	margin-inline: calc(var(--default-clickable-area) + 3 * var(--default-grid-baseline));
	text-align: center;
}

.copy-settings.modal-mask .dialog__content {
	padding-block-end: calc(var(--default-grid-baseline) * 3);
}

/* A bottom sheet below 600 px, where ModalPanel's own ends at 520 px. */
@media only screen and (width < 600px) {
	.copy-settings.modal-mask .modal-wrapper {
		align-items: flex-end;
	}

	.copy-settings.modal-mask .modal-wrapper .modal-container {
		position: absolute;
		top: auto;
		bottom: 0;
		width: 100%;
		max-width: none;
		height: auto;
		max-height: calc(100% - 24px - env(safe-area-inset-top, 0px));
		border-radius: var(--border-radius-container-large) var(--border-radius-container-large) 0 0;
	}

	.copy-settings.modal-mask .dialog__content {
		padding-block-end: calc(var(--default-grid-baseline) * 3 + env(safe-area-inset-bottom, 0px));
	}
}
</style>
