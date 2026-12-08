<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PageView } from '../logic/browse-preset.ts'

import { viewTip } from '../browse/view-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	view: PageView
}>()

const emit = defineEmits<{
	'update:view': [view: PageView]
}>()

const SEGMENTS: readonly { view: PageView, label: () => string }[] = [
	{ view: 'browse', label: () => t('honeycomb', 'Browse') },
	{ view: 'cull', label: () => t('honeycomb', 'Cull') },
]

/** Switches to the view unless it is already shown. */
function choose(view: PageView) {
	if (view !== props.view) {
		emit('update:view', view)
	}
}
</script>

<template>
	<div class="view-switch" role="group" :aria-label="t('honeycomb', 'View')">
		<button
			v-for="segment in SEGMENTS"
			:key="segment.view"
			type="button"
			class="view-switch__segment"
			:aria-pressed="props.view === segment.view"
			v-bind="tip(viewTip(segment.view))"
			@click="choose(segment.view)">
			{{ segment.label() }}
		</button>
	</div>
</template>

<style scoped>
.view-switch {
	display: inline-flex;
	flex: none;
	overflow: hidden;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: var(--border-radius-element);
}

.view-switch__segment {
	min-height: 28px;
	margin: 0;
	padding: 0 calc(3 * var(--default-grid-baseline));
	border: none;
	border-radius: 0;
	background: var(--color-main-background);
	color: var(--color-main-text);
	font-size: 13px;
	cursor: pointer;
}

.view-switch__segment + .view-switch__segment {
	border-inline-start: 1px solid var(--color-border-maxcontrast);
}

.view-switch__segment[aria-pressed="true"] {
	background: var(--color-primary-element-light);
	box-shadow: inset 0 0 0 2px var(--color-primary-element);
	font-weight: 600;
}

.view-switch__segment:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

@media (pointer: coarse) {
	.view-switch__segment {
		min-height: var(--default-clickable-area);
	}
}
</style>
