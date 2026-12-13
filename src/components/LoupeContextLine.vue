<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ContextSegment, ContextTarget } from '../logic/context-line.ts'

import { computed, ref, watch } from 'vue'
import { cutMiddle, foldSegments } from '../logic/context-line.ts'
import { t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'

/** Where the shown photo comes from, under the loupe's title row (LOUPE-001.41). */
const props = defineProps<{
	segments: readonly ContextSegment[]
	/** The open folder's state; null where the photo's source has none, such as Immich. */
	state: 'open' | 'done' | null
}>()

const emit = defineEmits<{
	/** Leads to the segment's level. */
	open: [to: ContextTarget]
}>()

/** Where the title row folds its buttons, the line folds its earlier segments (LOUPE-001.35). */
const folded = useMediaQuery('(max-width: 520px)')
const fold = computed(() => foldSegments(props.segments, folded.value))
const last = computed(() => cutMiddle(props.segments.at(-1)?.label ?? ''))
const sheetOpen = ref(false)
/** The marks of the folded levels and between two segments. */
const MORE_MARK = '…'
const SEPARATOR_MARK = '›'
const stateText = computed(() => (props.state === 'done' ? t('honeycomb', '✓ Done') : t('honeycomb', 'Open')))
/** The sheet lists the whole path and the state, which a phone leaves out of the line. */
const sheetShown = computed(() => sheetOpen.value && (fold.value.hidden.length > 0 || (folded.value && props.state !== null)))

watch(() => props.segments, () => {
	sheetOpen.value = false
})

/** Leads to the segment's level and closes the sheet. */
function open(segment: ContextSegment) {
	sheetOpen.value = false
	if (segment.to !== null) {
		emit('open', segment.to)
	}
}
</script>

<template>
	<nav class="loupe-context" :aria-label="t('honeycomb', 'Where this photo is')">
		<button
			v-if="fold.hidden.length > 0 || (folded && props.state !== null)"
			type="button"
			class="loupe-context__more"
			:aria-label="t('honeycomb', 'Show the whole path')"
			:aria-expanded="sheetShown"
			@click="sheetOpen = !sheetOpen">
			{{ MORE_MARK }}
		</button>
		<template v-for="(segment, index) in fold.shown" :key="index">
			<span v-if="index > 0" class="loupe-context__separator" aria-hidden="true">{{ SEPARATOR_MARK }}</span>
			<component
				:is="segment.to === null ? 'span' : 'button'"
				:type="segment.to === null ? undefined : 'button'"
				class="loupe-context__segment"
				:class="{ 'loupe-context__segment--last': index === fold.shown.length - 1 }"
				:title="segment.label"
				translate="no"
				@click="open(segment)">
				<template v-if="index === fold.shown.length - 1">
					<span class="loupe-context__head">{{ last.head }}</span><span class="loupe-context__tail">{{ last.tail }}</span>
				</template>
				<span v-else class="loupe-context__head">{{ segment.label }}</span>
			</component>
		</template>
		<span v-if="props.state !== null && !folded" class="loupe-context__state" :class="`loupe-context__state--${props.state}`">{{ stateText }}</span>
		<div v-if="sheetShown" class="loupe-context__sheet">
			<ol class="loupe-context__levels">
				<li v-for="(segment, index) in props.segments" :key="index">
					<button
						v-if="segment.to !== null"
						type="button"
						class="loupe-context__level"
						translate="no"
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
/* One reserved line on every entry path, so nothing under it moves (LOUPE-001.41). */
.loupe-context {
	--loupe-context-height: calc(8 * var(--default-grid-baseline));
	position: relative;
	/* Above the stage, so the hit area reaching below the line takes the tap. */
	z-index: 1;
	display: flex;
	align-items: center;
	gap: calc(1.5 * var(--default-grid-baseline));
	box-sizing: border-box;
	height: var(--loupe-context-height);
	padding: 0 calc(3 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small, 0.875em);
	white-space: nowrap;
}

.loupe-context .loupe-context__segment,
.loupe-context .loupe-context__more,
.loupe-context .loupe-context__level {
	position: relative;
	display: flex;
	align-items: center;
	min-height: var(--loupe-context-height);
	margin: 0;
	padding: 0 2px;
	border: 0;
	border-radius: 0;
	background: none;
	box-shadow: none;
	color: inherit;
	font: inherit;
}

button.loupe-context__segment,
.loupe-context__more {
	min-width: var(--default-clickable-area);
	cursor: pointer;
}

/* The hit area reaches 44 px below the line, never into the title row's buttons above. */
button.loupe-context__segment::after,
.loupe-context__more::after {
	position: absolute;
	inset: 0 0 calc(var(--loupe-context-height) - var(--default-clickable-area));
	content: '';
}

button.loupe-context__segment:hover,
button.loupe-context__level:hover {
	color: var(--color-main-text);
	text-decoration: underline;
}

.loupe-context__segment {
	flex: 0 100 auto;
	min-width: 0;
}

.loupe-context__more {
	flex: none;
	justify-content: center;
}

/* The last segment, the meaningful one, shrinks last and keeps its end. */
.loupe-context .loupe-context__segment--last {
	flex: 0 1 auto;
	color: var(--color-main-text);
	font-weight: bold;
}

/* Pre keeps a space at the cut, as in "Filter: Rejected". */
.loupe-context__head {
	min-width: 0;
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
	opacity: 0.5;
}

.loupe-context__state {
	flex: none;
	margin-inline-start: auto;
	padding: 1px calc(2 * var(--default-grid-baseline));
	border: 1px solid currentcolor;
	border-radius: var(--border-radius-pill);
	font-size: var(--font-size-small, 0.875em);
}

.loupe-context__state--open {
	color: var(--color-main-text);
}

.loupe-context__state--done {
	color: var(--color-success-text);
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

.loupe-context__sheet-state {
	display: flex;
	gap: calc(2 * var(--default-grid-baseline));
	align-items: center;
	margin: 0;
	padding-top: var(--default-grid-baseline);
}

.loupe-context__sheet-state .loupe-context__state {
	margin-inline-start: 0;
}
</style>
