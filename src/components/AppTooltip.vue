<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Schedule } from '../logic/long-press.ts'
import type { Box, TipPlacement } from '../logic/tooltip.ts'

import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { MARKER_STATES } from '../logic/file-marker.ts'
import { placeTip } from '../logic/tooltip.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { t } from '../shared/l10n.ts'
import { tip, TIP_ID, useTooltip } from '../shared/tooltip-flow.ts'
import { markerLegend } from './file-kind-words.ts'

const props = withDefaults(defineProps<{
	/** The timer of the hover delay and the long-press. */
	schedule?: Schedule
	/** Milliseconds on a monotonic clock. */
	now?: () => number
	/** The full-screen view to show in, as the browser shows nothing outside it; the page by default. */
	container?: string | undefined
}>(), {
	schedule: browserSchedule,
	now: () => performance.now(),
	container: 'body',
})

const bubble = useTemplateRef<HTMLElement>('bubble')
const safe = useTemplateRef<HTMLElement>('safe')
const { anchor, moves, drawn, tapped, hide } = useTooltip({ schedule: props.schedule, now: () => props.now() }, () => bubble.value)
const placement = ref<TipPlacement | null>(null)
const label = computed(() => anchor.value?.dataset.tip ?? '')
const key = computed(() => anchor.value?.dataset.tipKey)
/** The marker state a bubble with a legend explains; undefined for a plain tooltip (GRID-001.37). */
const state = computed(() => MARKER_STATES.find((each) => each === anchor.value?.dataset.tipState))
const sentence = computed(() => anchor.value?.dataset.tipSentence ?? '')
const legend = computed(() => state.value === undefined ? [] : markerLegend(state.value))

/** A rectangle as a box. */
const boxOf = ({ left, top, right, bottom }: DOMRect): Box => ({ left, top, right, bottom })

/** The screen without its safe areas (notch, home indicator). */
function frame(): Box {
	const inset = safe.value === null ? null : getComputedStyle(safe.value)
	const side = (value: string | undefined) => Number.parseFloat(value ?? '') || 0
	return { left: side(inset?.paddingLeft), top: side(inset?.paddingTop), right: window.innerWidth - side(inset?.paddingRight), bottom: window.innerHeight - side(inset?.paddingBottom) }
}

/** The photo shown in the loupe or series viewer, which the bubble keeps off. */
function photo(): Box | null {
	const shown = [...document.querySelectorAll('[data-tip-avoid]')].map((element) => element.getBoundingClientRect()).find((rect) => rect.width > 0 && rect.height > 0)
	return shown === undefined ? null : boxOf(shown)
}

/** Puts the bubble at the control once it has rendered. */
async function place(next: HTMLElement | null) {
	await nextTick()
	if (next === null || next !== anchor.value || bubble.value === null) {
		return
	}
	const { width, height } = bubble.value.getBoundingClientRect()
	placement.value = placeTip(boxOf(drawn(next).getBoundingClientRect()), { width, height }, frame(), photo())
}

watch(anchor, (next) => {
	placement.value = null
	return place(next)
})
watch(moves, () => place(anchor.value))

const style = computed(() => placement.value === null
	? { visibility: 'hidden' as const }
	: { left: `${placement.value.x}px`, top: `${placement.value.y}px`, '--tip-arrow': `${placement.value.arrow}px` })
</script>

<template>
	<Teleport :to="props.container">
		<div ref="safe" class="app-tooltip__safe" aria-hidden="true" />
		<div
			v-show="anchor !== null"
			:id="TIP_ID"
			ref="bubble"
			class="tip-bubble app-tooltip"
			:class="{ 'app-tooltip--marker': state !== undefined }"
			role="tooltip"
			:data-side="placement?.side"
			:style="style">
			<span class="app-tooltip__label">{{ label }}</span>
			<kbd v-if="key !== undefined">{{ key }}</kbd>
			<template v-if="state !== undefined">
				<span class="app-tooltip__sentence">{{ sentence }}</span>
				<ul class="app-tooltip__legend">
					<li v-for="row in legend" :key="row.state" :class="{ 'app-tooltip__current': row.current }">
						<span class="app-tooltip__mark">{{ row.mark }}</span>{{ row.title }}
					</li>
				</ul>
				<button
					v-if="tapped"
					type="button"
					class="app-tooltip__got"
					tabindex="-1"
					v-bind="tip(t('honeycomb', 'Got it'))"
					@click="hide">
					{{ t('honeycomb', 'Got it') }}
				</button>
			</template>
			<i class="tip-bubble__arrow" aria-hidden="true" />
		</div>
	</Teleport>
</template>

<!-- Unscoped: the look of every control whose tooltip says why it cannot run. -->
<style src="../app/blocked-controls.css" />

<style scoped>
.app-tooltip__safe {
	position: fixed;
	visibility: hidden;
	pointer-events: none;
	padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}

.app-tooltip {
	display: flex;
	align-items: center;
	gap: 8px;
	font-weight: 600;
}

.app-tooltip--marker {
	flex-direction: column;
	align-items: flex-start;
	gap: 2px;
	max-width: min(300px, calc(100vw - 16px));
	font-weight: 400;
}

.app-tooltip--marker .app-tooltip__label {
	font-weight: 700;
}

.app-tooltip__legend {
	display: grid;
	gap: 3px;
	width: 100%;
	margin: 6px 0 0;
	padding: 6px 0 0;
	border-top: 1px solid currentColor;
	font-size: 12px;
	list-style: none;
}

.app-tooltip__legend li {
	display: flex;
	gap: 6px;
}

.app-tooltip__current {
	font-weight: 700;
}

.app-tooltip__mark {
	flex: none;
	min-width: 62px;
	opacity: 0.8;
}

.app-tooltip__got {
	min-height: 32px;
	margin-top: 6px;
	padding: 0 10px;
	border: 1px solid currentColor;
	border-radius: var(--border-radius-small, 4px);
	background: none;
	color: inherit;
}

.app-tooltip kbd {
	min-width: 22px;
	padding: 0 5px;
	border: 1px solid currentColor;
	border-radius: var(--border-radius-small, 4px);
	font-family: inherit;
	text-align: center;
}
</style>

<style scoped src="./tip-bubble.css" />
