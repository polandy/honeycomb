<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { BarAction } from '../logic/action-overflow.ts'
import type { CommonDecision, DecisionIntent } from '../logic/decision-change.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SelectionEdit, SeriesOffer } from '../logic/series-menu.ts'

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import ColourLabels from './ColourLabels.vue'
import DownloadButton from './DownloadButton.vue'
import FlagButtons from './FlagButtons.vue'
import RatingButton from './RatingButton.vue'
import SelectionMore from './SelectionMore.vue'
import SeriesMenu from './SeriesMenu.vue'
import StarRating from './StarRating.vue'
import { COMPARED } from '../grid/grid-toolbar.ts'
import { barActions, COARSE_POINTER, planActionBar, targetFor } from '../logic/action-overflow.ts'
import { clearBottomInset, setBottomInset } from '../shared/bottom-inset.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** What the selected pictures share. */
	common: CommonDecision
	/** How many pictures are selected. */
	selected: number
	/** Why *Move* waits: a move runs; null when it may start. */
	moveBlocked?: string | null
	/** Why *Copy* waits: a copy runs; null when it may start. */
	copyBlocked?: string | null
	/** Why *Delete* waits: a selected photo is in flight; null when it may start. */
	deleteBlocked?: string | null
	/** Whether every selected picture is read only (GRID-003.16). */
	readOnly: boolean
	/** What the selection touches, for the *Series…* menu. */
	seriesOffer: SeriesOffer<Picture<ListingEntry>>
	/** Whether an admin protects the originals, which hides *Move* and *Delete* (ADR 0079). */
	originalsProtected?: boolean
	/** How many selected pictures would lose their RAW to *Remove RAWs…* (DELETE-003.16). */
	rawRemovable?: number
	/** Whether *Paste settings* stands in More, as the source offers Edit (EDIT-006.12). */
	pasteOffered?: boolean
	/** Why *Paste settings* cannot run; null when it can. */
	pasteBlocked?: string | null
	/** Whether *Export* stands in More, as the source offers Edit (EDIT-008.16). */
	exportOffered?: boolean
	/** Why *Export* cannot run; null when it can. */
	exportBlocked?: string | null
	/** Whether a download is being prepared (DOWNLOAD-001.15). */
	downloadBusy?: boolean
}>()

const emit = defineEmits<{ decide: [intent: DecisionIntent], tag: [], move: [], copy: [], delete: [], removeRaws: [], series: [edit: SelectionEdit], download: [], compare: [], pasteSettings: [], export: [] }>()

const bar = ref<HTMLElement | null>(null)
const available = ref(0)
const target = ref(targetFor(false))
let observer: ResizeObserver | undefined

/** Reads the room the row has and the pointer it is used with. */
function measure() {
	const element = bar.value
	if (element === null) {
		return
	}
	const style = getComputedStyle(element)
	available.value = Math.max(0, element.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0))
	target.value = targetFor(window.matchMedia(COARSE_POINTER).matches)
	setBottomInset(element.offsetHeight)
}

onMounted(() => {
	measure()
	if (bar.value !== null && typeof ResizeObserver !== 'undefined') {
		observer = new ResizeObserver(measure)
		observer.observe(bar.value)
	}
})
onBeforeUnmount(() => {
	observer?.disconnect()
	clearBottomInset()
})

/** Why nothing runs without a selection; null with one. */
const none = computed(() => (props.selected === 0 ? t('honeycomb', 'Select photos first') : null))
const off = computed(() => (props.readOnly ? t('honeycomb', 'Read only') : none.value))
const rawsBlocked = computed(() => none.value ?? props.deleteBlocked ?? ((props.rawRemovable ?? 0) === 0 ? t('honeycomb', 'No selected photo has a RAW to remove') : null))
const present = computed(() => barActions(props.originalsProtected === true, props.pasteOffered === true, props.exportOffered === true))
const plan = computed(() => planActionBar({ available: available.value, present: present.value, target: target.value }))
const shown = (action: BarAction) => !plan.value.overflow.includes(action)
</script>

<template>
	<div
		ref="bar"
		class="selection-bar action-bar"
		:class="{ 'selection-bar--labels': plan.labels }">
		<FlagButtons
			:flag="props.common.flag"
			:blocked="off"
			@flag="emit('decide', { kind: 'flag', flag: $event })" />
		<RatingButton
			v-if="plan.ratingFolded"
			:rating="props.common.rating"
			:blocked="off"
			@rate="emit('decide', { kind: 'rating', rating: $event })" />
		<StarRating
			v-else
			:rating="props.common.rating"
			:blocked="off"
			@rate="emit('decide', { kind: 'rating', rating: $event })" />
		<ColourLabels
			v-if="shown('label')"
			:colourLabel="props.common.colourLabel"
			:blocked="off"
			@choose="emit('decide', { kind: 'colourLabel', colourLabel: $event })" />
		<button
			v-if="shown('keepRaw')"
			type="button"
			class="selection-bar__button"
			:aria-pressed="props.common.keepRaw === true"
			:aria-label="props.common.canKeepRaw ? t('honeycomb', 'Keep RAW') : t('honeycomb', 'Keep RAW: only for pairs')"
			v-bind="blockedTip(t('honeycomb', 'Keep RAW'), off ?? (props.common.canKeepRaw ? null : t('honeycomb', 'only for pairs')), keyCap('keep-raw'), true)"
			@click="emit('decide', { kind: 'keepRaw' })">
			<AppIcon name="lock" />
			<span class="selection-bar__text">{{ t('honeycomb', 'Keep RAW') }}</span>
		</button>
		<button
			v-if="shown('tags')"
			type="button"
			class="selection-bar__button"
			:aria-label="t('honeycomb', 'Tags')"
			v-bind="blockedTip(t('honeycomb', 'Tags'), off, keyCap('tag'))"
			@click="emit('tag')">
			<AppIcon name="tag" />
			<span class="selection-bar__text">{{ t('honeycomb', 'Tags') }}</span>
		</button>
		<DownloadButton
			v-if="shown('download')"
			:blocked="none"
			:busy="props.downloadBusy ?? false"
			@download="emit('download')" />
		<NcButton
			v-if="props.originalsProtected !== true && shown('move')"
			v-bind="blockedTip(t('honeycomb', 'Move…'), none ?? props.moveBlocked, keyCap('move'))"
			@click="emit('move')">
			<template #icon>
				<AppIcon name="move" />
			</template>
			{{ t('honeycomb', 'Move…') }}
		</NcButton>
		<NcButton
			v-if="shown('copy')"
			v-bind="blockedTip(t('honeycomb', 'Copy…'), none ?? props.copyBlocked, keyCap('copy'))"
			@click="emit('copy')">
			<template #icon>
				<AppIcon name="copy" />
			</template>
			{{ t('honeycomb', 'Copy…') }}
		</NcButton>
		<NcButton
			v-if="props.originalsProtected !== true"
			variant="error"
			v-bind="blockedTip(t('honeycomb', 'Delete…'), none ?? props.deleteBlocked, keyCap('delete'))"
			@click="emit('delete')">
			<template #icon>
				<AppIcon name="trash" />
			</template>
			{{ t('honeycomb', 'Delete…') }}
		</NcButton>
		<SeriesMenu v-if="shown('series')" :offer="props.seriesOffer" @edit="emit('series', $event)" />
		<NcButton
			v-if="shown('compare')"
			v-bind="props.selected === COMPARED ? tip(t('honeycomb', 'Compare the 2 selected photos side by side')) : blockedTip(t('honeycomb', 'Compare'), t('honeycomb', 'Select exactly two photos'))"
			@click="emit('compare')">
			<template #icon>
				<AppIcon name="compare" />
			</template>
			{{ t('honeycomb', 'Compare') }}
		</NcButton>
		<NcButton
			v-if="props.originalsProtected !== true && shown('removeRaws')"
			variant="secondary"
			v-bind="blockedTip(t('honeycomb', 'Remove RAWs…'), rawsBlocked)"
			@click="emit('removeRaws')">
			<template #icon>
				<AppIcon name="imageBroken" />
			</template>
			{{ t('honeycomb', 'Remove RAWs…') }}
		</NcButton>
		<SelectionMore
			:overflow="plan.overflow"
			:common="props.common"
			:selected="props.selected"
			:decisionsBlocked="off"
			:moveBlocked="props.moveBlocked ?? null"
			:copyBlocked="props.copyBlocked ?? null"
			:deleteBlocked="props.deleteBlocked ?? null"
			:pasteBlocked="props.pasteBlocked ?? null"
			:exportBlocked="props.exportBlocked ?? null"
			:rawRemovable="props.rawRemovable ?? 0"
			:downloadBusy="props.downloadBusy ?? false"
			:seriesOffer="props.seriesOffer"
			@label="emit('decide', { kind: 'colourLabel', colourLabel: $event })"
			@keepRaw="emit('decide', { kind: 'keepRaw' })"
			@tag="emit('tag')"
			@download="emit('download')"
			@move="emit('move')"
			@copy="emit('copy')"
			@removeRaws="emit('removeRaws')"
			@pasteSettings="emit('pasteSettings')"
			@export="emit('export')"
			@series="emit('series', $event)"
			@compare="emit('compare')" />
		<span v-if="props.readOnly" class="action-bar__note">{{ t('honeycomb', 'Read only') }}</span>
	</div>
</template>

<style scoped>
.selection-bar {
	display: flex;
	flex-wrap: nowrap;
	align-items: center;
	gap: 6px;
	padding: calc(2 * var(--default-grid-baseline));
	padding-inline: max(calc(2 * var(--default-grid-baseline)), env(safe-area-inset-left)) max(calc(2 * var(--default-grid-baseline)), env(safe-area-inset-right));
	padding-bottom: max(calc(2 * var(--default-grid-baseline)), env(safe-area-inset-bottom));
	border-top: 1px solid var(--color-border);
	background: var(--color-main-background);
}

.selection-bar > * {
	flex: none;
}

.action-bar__note {
	flex: 0 1 auto;
	min-width: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.selection-bar__button {
	display: inline-flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	min-width: 34px;
	min-height: 34px;
	padding: 0 8px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.selection-bar__button:hover:not([aria-disabled='true'], [aria-pressed='true']) {
	background: var(--color-background-hover);
}

.selection-bar__button[aria-pressed='true'] {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
}

@media (pointer: coarse) {
	.selection-bar__button {
		min-width: 44px;
		min-height: 44px;
	}

	.selection-bar :deep(.button-vue) {
		min-height: 44px;
	}
}

/* Text shows only where the row has room for it; the hidden text still names the button (GRID-003.22). */
.selection-bar:not(.selection-bar--labels) .selection-bar__text,
.selection-bar:not(.selection-bar--labels) :deep(.colour-labels__text),
.selection-bar:not(.selection-bar--labels) :deep(.flag-buttons__label),
.selection-bar:not(.selection-bar--labels) :deep(.button-vue__text) {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}

.selection-bar:not(.selection-bar--labels) > :deep(.button-vue),
.selection-bar:not(.selection-bar--labels) > :deep(.button-vue--vue-secondary),
.selection-bar:not(.selection-bar--labels) :deep(.action-item > .button-vue) {
	padding-inline: 0;
	min-width: var(--default-clickable-area, 44px);
}

.selection-bar:not(.selection-bar--labels) .selection-bar__button {
	padding-inline: 0;
	justify-content: center;
}

.selection-bar--labels :deep(.flag-buttons__label--wide) {
	display: inline;
}

.selection-bar--labels :deep(.flag-buttons__button) {
	padding: 0 10px;
}
</style>
