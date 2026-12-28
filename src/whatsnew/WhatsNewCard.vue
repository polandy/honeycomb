<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { NewsSection } from './news.ts'

import { computed, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import WhatsNewPoints from './WhatsNewPoints.vue'
import { versionLabel } from '../shared/app-version.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	shown: boolean
	/** The releases since the user's last look, newest first (APP-007.5). */
	sections: readonly NewsSection[]
	/** The installed version. */
	version: string
}>()

const emit = defineEmits<{
	close: []
	/** The user wants the full list in *About*. */
	more: []
}>()

const TITLE_ID = 'whats-new-title'
/** The folder list, which takes the focus when the control it came from is gone. */
const FOLDER_LIST = '.folders-screen'

const card = useTemplateRef<HTMLElement>('whatsNew')
/** Whether the releases need their version as a heading, as the card's own line names another or only the newest. */
const headed = computed(() => props.sections.length > 1 || props.sections[0]?.version !== props.version)

/** The control the focus came from. */
let cameFrom: HTMLElement | null = null

/** Remembers where the focus came from; a move inside the card keeps it. */
function onFocusIn({ relatedTarget }: FocusEvent) {
	if (!(relatedTarget instanceof Node && card.value?.contains(relatedTarget))) {
		cameFrom = relatedTarget instanceof HTMLElement ? relatedTarget : null
	}
}

// Before the card leaves the page, as the browser would drop the focus to the body.
watch(() => props.shown, (shown) => {
	if (!shown && card.value?.contains(document.activeElement)) {
		const target = cameFrom?.isConnected ? cameFrom : document.querySelector<HTMLElement>(FOLDER_LIST)
		target?.focus({ preventScroll: true })
	}
})
</script>

<template>
	<div class="whats-new-place">
		<Transition>
			<section
				v-if="props.shown"
				ref="whatsNew"
				class="whats-new"
				:aria-labelledby="TITLE_ID"
				@focusin="onFocusIn">
				<!-- Focusable, so the keyboard can scroll it. -->
				<div class="whats-new__body" tabindex="0">
					<h2 :id="TITLE_ID" class="whats-new__title">
						{{ t('honeycomb', 'What\'s new') }}
					</h2>
					<p class="whats-new__version">
						{{ versionLabel({ honeycomb: props.version, nextcloud: null }) }}
					</p>
					<template v-for="(section, index) in props.sections" :key="section.version">
						<h3 v-if="headed" class="whats-new__release">
							{{ section.version }}
						</h3>
						<WhatsNewPoints :points="section.points" :brief="index > 0" />
					</template>
				</div>
				<div class="whats-new__actions">
					<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'More in About'))" @click="emit('more')">
						{{ t('honeycomb', 'More in About') }}
					</NcButton>
					<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Got it'), t('honeycomb', 'Esc'))" @click="emit('close')">
						{{ t('honeycomb', 'Got it') }}
					</NcButton>
				</div>
			</section>
		</Transition>
	</div>
</template>

<style scoped>
/* No height of its own at the foot of the page, so nothing moves; first in the page for the keyboard, last in the column. */
.whats-new-place {
	position: relative;
	z-index: 1500;
	flex: none;
	order: 1;
	height: 0;
}

.whats-new {
	position: absolute;
	inset-inline-start: calc(4 * var(--default-grid-baseline));
	bottom: calc(4 * var(--default-grid-baseline));
	display: flex;
	flex-direction: column;
	width: 380px;
	max-width: calc(100% - 8 * var(--default-grid-baseline));
	max-height: min(620px, calc(100dvh - var(--header-height) - 8 * var(--default-grid-baseline)));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-container);
	background: var(--color-main-background);
	box-shadow: 0 2px 8px var(--color-box-shadow);
}

.whats-new__body {
	overflow: auto;
	padding: calc(4 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline)) calc(2 * var(--default-grid-baseline));
}

.whats-new__title {
	margin: 0;
	font-size: calc(1.2 * var(--default-font-size));
	font-weight: bold;
}

.whats-new__version {
	color: var(--color-text-maxcontrast);
	font-size: var(--font-size-small);
	font-variant-numeric: tabular-nums;
}

.whats-new__release {
	margin: calc(4 * var(--default-grid-baseline)) 0 0;
	font-size: var(--default-font-size);
	font-weight: bold;
	font-variant-numeric: tabular-nums;
}

.whats-new__actions {
	display: flex;
	flex: none;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.whats-new.v-enter-active,
.whats-new.v-leave-active {
	transition: opacity 150ms;
}

.whats-new.v-enter-from,
.whats-new.v-leave-to {
	opacity: 0;
}

.whats-new.v-leave-active {
	pointer-events: none;
}

@media (max-width: 519px) {
	.whats-new {
		inset-inline: calc(3 * var(--default-grid-baseline));
		bottom: calc(3 * var(--default-grid-baseline));
		width: auto;
		max-width: none;
		max-height: 60dvh;
	}

	/* The headings only: the sentences are in About. */
	.whats-new :deep(.whats-new-points__text) {
		display: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.whats-new.v-enter-active,
	.whats-new.v-leave-active {
		transition: none;
	}
}
</style>
