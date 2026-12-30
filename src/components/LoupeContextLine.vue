<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ContextSegment, ContextTarget } from '../logic/context-line.ts'
import type { ObserveSize } from '../shared/observe-size.ts'

import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { cutMiddle, sameSegments } from '../logic/context-line.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { observeElementSize } from '../shared/observe-size.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** Where the shown photo comes from, inside the loupe's title row after the name (LOUPE-001.41). */
const props = withDefaults(defineProps<{
	segments: readonly ContextSegment[]
	/** The open folder's state; null where the photo's source has none, such as Immich. */
	state: 'open' | 'done' | null
	/** Whether the sheet with every level shows; the name or the "…" opens it. */
	sheetOpen?: boolean
	observeSize?: ObserveSize
}>(), { sheetOpen: false, observeSize: observeElementSize })

const emit = defineEmits<{
	/** Leads to the segment's level. */
	open: [to: ContextTarget]
	'update:sheetOpen': [open: boolean]
	/** Whether not even the "…" fits, so the name opens the sheet as on a phone. */
	crowded: [crowded: boolean]
}>()

/** Where the title row folds its buttons, the path leaves the row for the sheet (LOUPE-001.35). */
const folded = useMediaQuery('(max-width: 520px)')
const last = computed(() => cutMiddle(props.segments.at(-1)?.label ?? ''))
/** How many of the earliest levels leave the row, since each keeps a whole tap target; a "…" stands for them. */
const dropped = ref(0)
const crowded = ref(false)
/** Whether the levels shown are the ones that fit, for the e2e to wait on. */
const fitted = ref(false)
const shown = computed(() => props.segments.slice(dropped.value).map((segment, index) => ({ segment, index: dropped.value + index })))
const nav = useTemplateRef<HTMLElement>('nav')
/** The marks of the levels that left the row and between two segments. */
const MORE_MARK = '…'
const SEPARATOR_MARK = '›'
const stateText = computed(() => (props.state === 'done' ? t('honeycomb', '✓ Done') : t('honeycomb', 'Open')))

/** What a failed fit is logged as. */
const FIT_TASK = 'fit the path into the title row'
let fitting = 0
/** Whether a part of the line is cut: past the line's end, or a level narrower than its own words, which then run under the next part. */
const cut = (line: HTMLElement) => line.scrollWidth > line.clientWidth || [...line.children].some((part) => part.scrollWidth > part.clientWidth)
/** Lets the earliest levels leave while the line overflows. */
async function dropLevels(overflows: () => boolean) {
	while (overflows() && dropped.value < props.segments.length) {
		dropped.value++
		await nextTick()
	}
}
/** Starts from the whole path and lets the earliest levels leave until the rest fits the row; a newer call ends an older one. */
async function fit() {
	const run = ++fitting
	const overflows = () => run === fitting && nav.value !== null && cut(nav.value)
	dropped.value = 0
	crowded.value = false
	fitted.value = false
	await nextTick()
	await dropLevels(overflows)
	if (run === fitting && !overflows()) {
		// The row's "·" joins it with the path and takes room from it.
		emit('crowded', false)
		await nextTick()
		await dropLevels(overflows)
	}
	if (run === fitting) {
		crowded.value = overflows()
		fitted.value = true
		emit('crowded', crowded.value)
	}
}

/** The words of the name and the chips beside the path; the row's own "·" and the path itself do not count. */
const besideText = () => [...nav.value?.parentElement?.children ?? []].filter((part) => !part.matches('.loupe-context, [aria-hidden]')).map((part) => part.textContent).join('\n')
let fittedBeside = ''
/** The name and the chips take their room from the path without a change of the box's width. */
const beside = new MutationObserver(() => {
	const text = besideText()
	if (text !== fittedBeside) {
		fittedBeside = text
		fireAndLog(fit(), FIT_TASK)
	}
})
let stopObserving: (() => void) | null = null
let observedWidth: number | null = null
/** Ends the watch on the row. */
function stop() {
	stopObserving?.()
	stopObserving = null
	beside.disconnect()
}
/** Watches the room of the line, where the row shows one. */
function observe() {
	stop()
	observedWidth = null
	const box = nav.value?.parentElement
	if (box) {
		fittedBeside = besideText()
		beside.observe(box, { childList: true, subtree: true, characterData: true })
		stopObserving = props.observeSize(box, (width) => {
			if (width !== observedWidth) {
				observedWidth = width
				fireAndLog(fit(), FIT_TASK)
			}
		})
	}
}
// Also when a phone turned to landscape brings the line into a row that had none.
watch(nav, observe)
onBeforeUnmount(stop)

// The loupe hands a new list on unrelated updates; only a different path closes the sheet and refits.
watch(() => props.segments, (now, before) => {
	if (sameSegments(now, before)) {
		return
	}
	if (props.sheetOpen) {
		emit('update:sheetOpen', false)
	}
	fireAndLog(fit(), FIT_TASK)
})

/** Leads to the segment's level and closes the sheet. */
function open(segment: ContextSegment) {
	if (props.sheetOpen) {
		emit('update:sheetOpen', false)
	}
	if (segment.to !== null) {
		emit('open', segment.to)
	}
}
</script>

<template>
	<nav
		v-if="!folded"
		ref="nav"
		class="loupe-context"
		:class="{ 'loupe-context--crowded': crowded }"
		:data-fitted="fitted || undefined"
		:aria-label="t('honeycomb', 'Where this photo is')">
		<template v-if="!crowded">
			<button
				v-if="dropped > 0"
				type="button"
				class="loupe-context__more"
				:aria-label="t('honeycomb', 'Show the whole path')"
				:aria-expanded="props.sheetOpen"
				v-bind="tip(t('honeycomb', 'Show the whole path'))"
				@click="emit('update:sheetOpen', !props.sheetOpen)">
				{{ MORE_MARK }}
			</button>
			<template v-for="{ segment, index } in shown" :key="index">
				<span v-if="index > 0" class="loupe-context__separator" aria-hidden="true">{{ SEPARATOR_MARK }}</span>
				<component
					:is="segment.to === null ? 'span' : 'button'"
					:type="segment.to === null ? undefined : 'button'"
					class="loupe-context__segment"
					:class="{ 'loupe-context__segment--last': index === props.segments.length - 1 }"
					v-bind="tip(segment.label)"
					translate="no"
					@click="open(segment)">
					<template v-if="index === props.segments.length - 1">
						<span class="loupe-context__head">{{ last.head }}</span><span class="loupe-context__tail">{{ last.tail }}</span>
					</template>
					<span v-else class="loupe-context__head">{{ segment.label }}</span>
				</component>
			</template>
			<span v-if="props.state !== null && dropped < props.segments.length" class="loupe-context__state" :class="`loupe-context__state--${props.state}`">{{ stateText }}</span>
		</template>
	</nav>
	<nav v-if="props.sheetOpen" class="loupe-context loupe-context--sheet" :aria-label="t('honeycomb', 'Where this photo is')">
		<div class="loupe-context__sheet">
			<ol class="loupe-context__levels">
				<li v-for="(segment, index) in props.segments" :key="index">
					<button
						v-if="segment.to !== null"
						type="button"
						class="loupe-context__level"
						translate="no"
						v-bind="tip(segment.label)"
						@click="open(segment)">
						{{ segment.label }}
					</button>
					<span v-else class="loupe-context__level" translate="no">{{ segment.label }}</span>
				</li>
			</ol>
			<p v-if="props.state !== null" class="loupe-context__sheet-state">
				{{ t('honeycomb', 'Folder') }} <span class="loupe-context__state" :class="`loupe-context__state--${props.state}`">{{ stateText }}</span>
			</p>
		</div>
	</nav>
</template>

<style scoped>
/* The path shares the title row's one line and gives way long before the name; its levels take taps over the row's full height (LOUPE-001.41). */
.loupe-context {
	display: flex;
	flex: 0 1000 auto;
	align-items: stretch;
	align-self: stretch;
	gap: calc(1.5 * var(--default-grid-baseline));
	min-width: 0;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	white-space: nowrap;
}

.loupe-context .loupe-context__segment,
.loupe-context .loupe-context__more,
.loupe-context .loupe-context__level {
	display: flex;
	align-items: center;
	margin: 0;
	padding: 0 2px;
	border: 0;
	border-radius: 0;
	background: none;
	box-shadow: none;
	color: inherit;
	font: inherit;
}

/* A level that leaves the row leaves whole, so every one shown keeps a full tap target. */
button.loupe-context__segment,
.loupe-context .loupe-context__more {
	justify-content: center;
	min-width: var(--default-clickable-area);
	cursor: pointer;
}

.loupe-context .loupe-context__more {
	flex: none;
	justify-content: center;
}

button.loupe-context__segment:hover,
button.loupe-context__level:hover {
	color: var(--color-main-text);
	text-decoration: underline;
}

/* The earlier segments shrink first. */
.loupe-context__segment {
	flex: 0 100 auto;
	min-width: 1.5em;
}

/* The last segment, the meaningful one, shrinks last and keeps its end. */
.loupe-context .loupe-context__segment--last {
	flex: 0 1 auto;
	color: var(--color-main-text);
	font-weight: bold;
}

/* Pre keeps a space at the cut, as in "Filter: Rejected"; the cut keeps room for its "…". */
.loupe-context__head {
	min-width: 1em;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: pre;
}

.loupe-context__tail,
.loupe-context__separator {
	flex: none;
	white-space: pre;
}

.loupe-context__separator {
	align-self: center;
	opacity: 0.5;
}

.loupe-context__state {
	flex: none;
	align-self: center;
	padding: 1px calc(2 * var(--default-grid-baseline));
	border: 1px solid currentcolor;
	border-radius: var(--border-radius-pill);
	font-size: 13px;
}

.loupe-context__state--open {
	color: var(--color-main-text);
}

.loupe-context__state--done {
	color: var(--color-success-text);
}

/* Without room even for the "…" the path takes no place; the name opens the sheet. */
.loupe-context--crowded {
	display: none;
}

/* On a phone the path is a sheet under the row, opened from the name. */
.loupe-context--sheet {
	display: block;
	overflow: visible;
}

.loupe-context__sheet {
	position: absolute;
	z-index: 2;
	top: 100%;
	inset-inline: var(--default-grid-baseline);
	padding: calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-large);
	background: var(--color-background-dark);
	box-shadow: 0 2px 12px var(--color-box-shadow);
	font-size: var(--font-size-small, 0.875em);
	white-space: normal;
}

.loupe-context__levels {
	margin: 0;
	padding: 0;
	list-style: none;
}

.loupe-context__level {
	min-height: var(--default-clickable-area);
	overflow-wrap: anywhere;
	text-align: start;
}

button.loupe-context__level {
	cursor: pointer;
}

.loupe-context__sheet-state {
	display: flex;
	gap: calc(2 * var(--default-grid-baseline));
	align-items: center;
	margin: 0;
	padding-top: var(--default-grid-baseline);
}
</style>
