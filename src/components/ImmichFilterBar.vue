<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichKind } from '../logic/immich-asset.ts'
import type { ImmichCounts } from '../logic/immich-counts.ts'
import type { ImmichFilterChoices } from '../logic/immich-filter-choices.ts'
import type { ImmichFilters } from '../logic/immich-filters.ts'

import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ImmichTimeFilter from './ImmichTimeFilter.vue'
import RatingFilter from './RatingFilter.vue'
import { deviceLabel, kindLabel } from '../immich/immich-filter-text.ts'
import { toggleChip } from '../logic/picture-filter.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { revealChip, revealPressed } from '../shared/reveal-chip.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	filters: ImmichFilters
	/** The chips with the server's counts, none while counting (IMMICH-002.30). */
	choices: ImmichFilterChoices
	/** Whether a filter differs from its default, so *Clear filters* is enabled (IMMICH-002.31). */
	changed: boolean
	/** The listing's counts for the summary line a phone's toolbar no longer holds; `null` until they arrive. */
	counts: ImmichCounts | null
}>()

const emit = defineEmits<{
	'update:filters': [filters: ImmichFilters]
	clear: []
}>()

/** One chip as the template draws it. */
interface Chip {
	readonly key: string
	readonly label: string
	readonly count: number | null
	/** The number before, whose space the chip keeps while counting. */
	readonly held: number | null
	readonly pressed: boolean
	/** Why the chip cannot be chosen, `null` when it can. */
	readonly blocked: string | null
	readonly choose: () => void
}

/** The chips as last counted: without their numbers a line would narrow and its scrolled chips slide. */
const counted = shallowRef<ImmichFilterChoices | null>(null)
watch(() => props.choices, (choices) => {
	if (props.counts !== null) {
		counted.value = choices
	}
}, { immediate: true })

/** The choice's number as last counted. */
function heldCount<T>(choices: readonly { readonly value: T, readonly count: number | null }[] | undefined, value: T): number | null {
	return choices?.find((choice) => choice.value === value)?.count ?? null
}

const groups = computed(() => {
	const { filters, choices } = props
	const shown: { label: string, chips: Chip[], note: string | null }[] = [{
		label: t('honeycomb', 'Kind'),
		note: choices.kinds.every(({ available }) => available)
			? null
			: t('honeycomb', 'Classifying your library. Screenshots and Messenger images become available when the first run has finished; until then they count as Photos.'),
		chips: choices.kinds.map(({ value, count, available }) => ({ key: value, label: kindLabel(value), count, held: heldCount(counted.value?.kinds, value), pressed: filters.kinds.has(value), blocked: available ? null : t('honeycomb', 'Not available yet'), choose: () => toggleKind(value) })),
	}]
	// While counting the group keeps its place, so the grid below does not move when the counts bring the devices.
	if (choices.devices.length > 0 || props.counts === null) {
		shown.push({
			label: t('honeycomb', 'Device'),
			note: null,
			chips: choices.devices.map(({ value, count }) => ({ key: String(value), label: deviceLabel(value), count, held: heldCount(counted.value?.devices, value), pressed: filters.devices.has(value), blocked: null, choose: () => update({ devices: toggleChip(filters.devices, value) }) })),
		})
	}
	return shown
})

/** The summary after its bold matching count, "of M photos · K decided". */
const summaryRest = computed(() => {
	if (props.counts === null) {
		return ''
	}
	const { total, decided } = props.counts
	return ` ${n('honeycomb', 'of {total} photo', 'of {total} photos', total, { total: formatNumber(total) }, PLAIN_TEXT)} · ${n('honeycomb', '{count} decided', '{count} decided', decided, { count: formatNumber(decided) }, PLAIN_TEXT)}`
})

const lines = useTemplateRef<HTMLElement[]>('lines')

/** The kind the user ticked or unticked last here, with the choice it left; a choice from elsewhere, as an album's stored one, is another. */
let lastKind: { readonly kind: ImmichKind, readonly chosen: ImmichFilters['kinds'] } | null = null

/** The chip of the kind line the user used last, while its choice still applies. */
function usedKindChip(line: HTMLElement): Element | null {
	const { kinds } = props.filters
	if (lastKind === null || lastKind.chosen.size !== kinds.size || ![...lastKind.chosen].every((kind) => kinds.has(kind))) {
		return null
	}
	return line.querySelector(`[aria-label="${kindLabel(lastKind.kind)}"]`)
}

/** Brings the chip the user used last, else the first ticked one, of each line into view, so no filter applies unseen and no line moves without need. */
async function revealTicked() {
	await nextTick()
	lines.value?.forEach((line) => {
		const used = usedKindChip(line)
		if (used === null) {
			revealPressed(line)
		} else {
			revealChip(line, used)
		}
	})
}

onMounted(revealTicked)
// Only a changed list moves a line; ticking a chip leaves it where the user scrolled it.
watch(() => JSON.stringify(props.choices.devices.map(({ value }) => value)), revealTicked)

/** Ticks or unticks a kind and remembers that it was done here. */
function toggleKind(kind: ImmichKind) {
	const chosen = toggleChip(props.filters.kinds, kind)
	lastKind = { kind, chosen }
	update({ kinds: chosen })
}

/** Emits the filters with the changes applied. */
function update(changes: Partial<ImmichFilters>) {
	emit('update:filters', { ...props.filters, ...changes })
}
</script>

<template>
	<div class="filter-bar">
		<p class="filter-bar__summary">
			<template v-if="props.counts === null">
				{{ t('honeycomb', 'Counting…') }}
			</template>
			<template v-else>
				<b>{{ formatNumber(props.counts.matching) }}</b>{{ summaryRest }}
			</template>
		</p>
		<ImmichTimeFilter :time="props.filters.time" :choices="props.choices.time" @choose="update({ time: $event })" />
		<RatingFilter :rating="props.filters.rating" :comparison="props.filters.comparison" @update="update" />
		<div
			v-for="group in groups"
			:key="group.label"
			class="filter-bar__group immich-filter-bar__group"
			:class="{ 'immich-filter-bar__group--reserved': group.chips.length === 0 }"
			role="group"
			:aria-label="group.label">
			<span class="filter-bar__label" aria-hidden="true">{{ group.label }}</span>
			<div ref="lines" class="filter-bar__chips filter-bar__line">
				<button
					v-for="chip in group.chips"
					:key="chip.key"
					type="button"
					class="filter-bar__chip"
					:aria-label="chip.label"
					:aria-pressed="chip.pressed"
					v-bind="blockedTip(chip.label, chip.blocked)"
					@click="chip.blocked === null && chip.choose()">
					{{ chip.label }}
					<span v-if="chip.blocked !== null" class="immich-filter-bar__count">{{ chip.blocked }}</span>
					<span v-else-if="chip.count !== null" class="immich-filter-bar__count">{{ formatNumber(chip.count) }}</span>
					<span v-else-if="chip.held !== null" class="immich-filter-bar__count immich-filter-bar__count--held">{{ formatNumber(chip.held) }}</span>
				</button>
				<span v-if="group.note !== null" class="immich-filter-bar__note" role="status">{{ group.note }}</span>
			</div>
		</div>
		<div class="filter-bar__end">
			<NcButton v-bind="blockedTip(t('honeycomb', 'Clear filters'), props.changed ? null : t('honeycomb', 'No filter is set'))" @click="emit('clear')">
				{{ t('honeycomb', 'Clear filters') }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped src="./filter-bar.css" />

<style scoped>
/* The toolbar's count leaves its row below 600 px and opens the bar instead (IMMICH-002.39). */
.filter-bar__summary {
	display: none;
	flex-basis: 100%;
	margin: 0;
	color: var(--color-text-maxcontrast);
	font-variant-numeric: tabular-nums;
}

.filter-bar__summary b {
	color: var(--color-main-text);
}

@container immich-screen (max-width: 599px) {
	.filter-bar__summary {
		display: block;
	}
}

.immich-filter-bar__group--reserved {
	visibility: hidden;
}

/* In the panel a group's width and height do not depend on its chips, so counts and devices never wrap it or move the grid. */
@media (min-width: 900px) {
	.filter-bar {
		align-items: flex-start;
	}

	.immich-filter-bar__group {
		flex: 1 1 440px;
		min-width: 0;
	}
}

.immich-filter-bar__count {
	font-weight: normal;
}

.immich-filter-bar__count--held {
	visibility: hidden;
}

/* In the sheet a row of its own below the chips; in the panel the end of their line, whose height must not grow (IMMICH-007.7). */
.immich-filter-bar__note {
	flex: 1 0 100%;
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small, 13px);
}

@media (min-width: 900px) {
	.immich-filter-bar__note {
		flex: none;
		line-height: 34px;
		white-space: nowrap;
	}
}

@media (min-width: 900px) and (pointer: coarse) {
	.immich-filter-bar__note {
		line-height: 44px;
	}
}
</style>
