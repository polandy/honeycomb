<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { TimeChoices } from '../logic/immich-filter-choices.ts'
import type { CountedTimeOption, TimeOption } from '../logic/immich-filters.ts'

import { computed, nextTick, onMounted, useTemplateRef, watch } from 'vue'
import { monthLabel, timeLabel } from '../immich/immich-filter-text.ts'
import { sameTimeOption } from '../logic/immich-filters.ts'
import { rovingIndex } from '../logic/roving-keys.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	time: TimeOption
	choices: TimeChoices
}>()

const emit = defineEmits<{
	choose: [time: TimeOption]
}>()

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)

const years = useTemplateRef<HTMLElement>('years')

/** The month row: the whole year and Jan to Dec, disabled and without numbers until a year is chosen. */
const months = computed(() => {
	const { year, months: counted } = props.choices
	if (year === null) {
		const blocked = t('honeycomb', 'No year is chosen')
		return [{ key: 'allYear', label: t('honeycomb', 'Pick a year'), count: null, pressed: false, blocked, option: null }, ...MONTHS.map((month) => ({ key: String(month), label: monthLabel(month), count: null, pressed: false, blocked, option: null }))]
	}
	return counted.map(({ option, count }, index) => {
		const pressed = sameTimeOption(option, props.time)
		return {
			key: index === 0 ? 'allYear' : String(index),
			label: index === 0 ? t('honeycomb', 'All of {year}', { year: String(year) }) : monthLabel(index),
			count,
			pressed,
			blocked: count === 0 && !pressed ? t('honeycomb', 'No photos from this month') : null,
			option,
		}
	})
})

/** Whether a chip of the year row stands for the chosen year, a month of it, or the chosen other option. */
function yearPressed({ option }: CountedTimeOption): boolean {
	return option.kind === 'year' ? option.year === props.choices.year : sameTimeOption(option, props.time)
}

/** Moves the focus along the year row with the arrow keys, `Home` and `End`. */
function rove(event: KeyboardEvent) {
	const chips = [...years.value!.querySelectorAll<HTMLButtonElement>('button')]
	const next = rovingIndex(event.key, chips.findIndex((chip) => chip === event.target), chips.length)
	if (next !== null) {
		event.preventDefault()
		chips[next]!.focus()
		revealChip(chips[next]!)
	}
}

/** Scrolls the row sideways only as far as a cut-off chip needs, never the page around it. */
function revealChip(chip: Element) {
	const row = years.value!.getBoundingClientRect()
	const box = chip.getBoundingClientRect()
	if (box.left < row.left) {
		years.value!.scrollLeft += box.left - row.left
	} else if (box.right > row.right) {
		years.value!.scrollLeft += box.right - row.right
	}
}

/** Brings the chosen year's chip into the narrow row. */
async function revealChosen() {
	await nextTick()
	const chosen = years.value?.querySelector('[aria-pressed="true"]')
	if (chosen) {
		revealChip(chosen)
	}
}

onMounted(revealChosen)
watch(() => props.choices.year, revealChosen)
</script>

<template>
	<div class="filter-bar__group immich-time" role="group" :aria-label="t('honeycomb', 'Time')">
		<span class="filter-bar__label" aria-hidden="true">{{ t('honeycomb', 'Time') }}</span>
		<div
			ref="years"
			class="immich-time__years"
			role="group"
			:aria-label="t('honeycomb', 'Year')"
			@keydown="rove">
			<button
				v-for="choice in props.choices.row"
				:key="choice.option.kind === 'year' ? choice.option.year : choice.option.kind"
				type="button"
				class="filter-bar__chip"
				:aria-pressed="yearPressed(choice)"
				v-bind="tip(timeLabel(choice.option))"
				@click="emit('choose', choice.option)">
				{{ timeLabel(choice.option) }}
				<span v-if="choice.count !== null" class="immich-time__count">{{ formatNumber(choice.count) }}</span>
			</button>
		</div>
		<div
			class="immich-time__months"
			role="group"
			:aria-label="props.choices.year === null ? t('honeycomb', 'Month') : t('honeycomb', 'Month of {year}', { year: String(props.choices.year) })">
			<button
				v-for="month in months"
				:key="month.key"
				type="button"
				class="filter-bar__chip"
				:class="{ 'immich-time__whole': month.key === 'allYear' }"
				:aria-pressed="month.pressed"
				v-bind="blockedTip(month.label, month.blocked)"
				@click="month.option !== null && emit('choose', month.option)">
				{{ month.label }}
				<span v-if="month.count !== null" class="immich-time__count">{{ formatNumber(month.count) }}</span>
			</button>
		</div>
	</div>
</template>

<style scoped src="./filter-bar.css" />

<style scoped>
.immich-time {
	flex-basis: 100%;
	min-width: 0;
	gap: calc(1.5 * var(--default-grid-baseline));
}

/* One line that scrolls sideways on a narrow screen. */
.immich-time__years {
	display: flex;
	gap: var(--default-grid-baseline);
	padding-bottom: var(--default-grid-baseline);
	overflow-x: auto;
	scrollbar-width: thin;
}

.immich-time__years .filter-bar__chip {
	flex: none;
}

/* Fixed places: the whole year on its own line, then twelve equal cells, so no chip moves on a choice. */
.immich-time__months {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
	gap: var(--default-grid-baseline);
}

.immich-time__whole {
	grid-column: 1 / -1;
	justify-self: start;
	width: 200px;
	max-width: 100%;
}

.immich-time__count {
	font-weight: normal;
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
}
</style>
