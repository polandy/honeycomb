<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { AlbumMark } from '../immich/immich-album-done.ts'
import type { ImmichWrite } from '../immich/immich-write.ts'
import type { Flag } from '../logic/decision.ts'
import type { ImmichCounts } from '../logic/immich-counts.ts'

import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import FlagFilter from './FlagFilter.vue'
import ImmichWriteButton from './ImmichWriteButton.vue'
import SelectionRow from './SelectionRow.vue'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flags: ReadonlySet<Flag>
	/** The counts of the listing; `null` until they arrive. */
	counts: ImmichCounts | null
	activeFilters: number
	filtersOpen: boolean
	/** The id of the filter panel or sheet *Filters* opens. */
	filtersId?: string | undefined
	selecting: boolean
	selected: number
	/** *Write to Immich* on the opened connection; without it the button is not shown (IMMICH-004.25). */
	write?: ImmichWrite | undefined
	/** *Mark done* or *Reopen* of the open album; none in the library (IMMICH-005.50). */
	mark?: AlbumMark | null
}>()

const emit = defineEmits<{
	'update:flags': [flags: ReadonlySet<Flag>]
	'update:filtersOpen': [open: boolean]
	'update:selecting': [selecting: boolean]
	selectAll: []
	selectNone: []
	/** *Mark done* or *Reopen* was pressed. */
	toggleDone: []
}>()

const markLabel = computed(() => (props.mark?.done ? t('honeycomb', 'Reopen') : t('honeycomb', 'Mark done')))
const markingLabel = computed(() => (props.mark?.done ? t('honeycomb', 'Reopening…') : t('honeycomb', 'Marking…')))

const countText = computed(() => {
	if (props.counts === null) {
		return t('honeycomb', 'Counting…')
	}
	const { matching, total, decided } = props.counts
	const shown = n('honeycomb', '{matching} of {total} photo', '{matching} of {total} photos', total, { matching: formatNumber(matching), total: formatNumber(total) }, PLAIN_TEXT)
	return `${shown} · ${n('honeycomb', '{count} decided', '{count} decided', decided, { count: formatNumber(decided) }, PLAIN_TEXT)}`
})
const shortCountText = computed(() => {
	if (props.counts === null) {
		return t('honeycomb', 'Counting…')
	}
	const { matching, total, decided } = props.counts
	return `${t('honeycomb', '{matching} of {total}', { matching: formatNumber(matching), total: formatNumber(total) }, undefined, PLAIN_TEXT)} · ${n('honeycomb', '{count} decided', '{count} decided', decided, { count: formatNumber(decided) }, PLAIN_TEXT)}`
})
const lead = ref<HTMLElement | null>(null)
/** The lead's class that hides the chips' counts. */
const ICONS_ONLY = 'grid-toolbar__lead--icons-only'
let observer: ResizeObserver | undefined

/** Shows the chip counts, then drops them when the lead overflows, so any font or count size fits (IMMICH-002.39). */
function fit() {
	const element = lead.value
	if (element === null) {
		return
	}
	element.classList.remove(ICONS_ONLY)
	element.classList.toggle(ICONS_ONLY, element.scrollWidth > element.clientWidth)
}

onMounted(() => {
	fit()
	observer = new ResizeObserver(fit)
	if (lead.value?.parentElement) {
		observer.observe(lead.value.parentElement)
	}
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.counts, props.activeFilters, props.selecting, props.selected, props.write?.pending.value], fit, { flush: 'post' })

const filtersLabel = computed(() => props.activeFilters > 0
	? t('honeycomb', 'Filters ({count})', { count: formatNumber(props.activeFilters) })
	: t('honeycomb', 'Filters'))

const filtersButton = useTemplateRef<InstanceType<typeof NcButton>>('filtersButton')

defineExpose({
	/** Puts the focus back on *Filters*, as the closed sheet asks (IMMICH-007.5). */
	focusFilters: () => {
		const element: unknown = filtersButton.value?.$el
		if (element instanceof HTMLElement) {
			element.focus()
		}
	},
})
</script>

<template>
	<div class="immich-toolbar">
		<div class="grid-toolbar grid-toolbar--immich">
			<div ref="lead" class="grid-toolbar__lead">
				<FlagFilter
					:flags="props.flags"
					:counts="props.counts?.flags ?? null"
					@update:flags="emit('update:flags', $event)" />
				<span class="immich-toolbar__count immich-toolbar__count--long">{{ countText }}</span>
				<span class="immich-toolbar__count immich-toolbar__count--short">{{ shortCountText }}</span>
			</div>
			<div class="grid-toolbar__actions">
				<NcButton
					ref="filtersButton"
					variant="tertiary"
					:ariaLabel="filtersLabel"
					v-bind="tip(t('honeycomb', 'Filter'))"
					:aria-pressed="props.filtersOpen"
					:aria-expanded="props.filtersOpen"
					:aria-controls="props.filtersId"
					@click="emit('update:filtersOpen', !props.filtersOpen)">
					<template #icon>
						<AppIcon name="filter" />
					</template>
					<span
						v-if="props.activeFilters > 0"
						class="grid-toolbar__badge"
						:class="{ 'grid-toolbar__badge--pressed': props.filtersOpen }"
						aria-hidden="true">
						{{ formatNumber(props.activeFilters) }}
					</span>
				</NcButton>
				<NcButton
					variant="tertiary"
					:ariaLabel="props.selecting && props.selected > 0 ? t('honeycomb', 'Select: {count} selected', { count: formatNumber(props.selected) }) : t('honeycomb', 'Select')"
					v-bind="tip(t('honeycomb', 'Select'))"
					:aria-pressed="props.selecting"
					@click="emit('update:selecting', !props.selecting)">
					<template #icon>
						<AppIcon name="select" />
					</template>
					<span v-if="props.selecting && props.selected > 0" class="grid-toolbar__badge grid-toolbar__badge--pressed" aria-hidden="true">{{ formatNumber(props.selected) }}</span>
				</NcButton>
				<ImmichWriteButton v-if="props.write !== undefined" :pending="props.write.pending.value" @open="props.write.open()" />
			</div>
			<SelectionRow
				v-if="props.selecting"
				:selected="props.selected"
				:allLabel="t('honeycomb', 'Select all (loaded)')"
				@selectAll="emit('selectAll')"
				@selectNone="emit('selectNone')"
				@done="emit('update:selecting', false)" />
		</div>
		<div v-if="props.mark" class="immich-toolbar__album" :class="{ 'immich-toolbar__album--empty': props.mark.empty }">
			<BusyButton
				:busy="props.mark.busy"
				:busyLabel="markingLabel"
				v-bind="blockedTip(markLabel, props.mark.blocked)"
				@click="props.mark.blocked === null && emit('toggleDone')">
				{{ markLabel }}
			</BusyButton>
		</div>
	</div>
</template>

<style scoped src="./grid-toolbar.css" />
