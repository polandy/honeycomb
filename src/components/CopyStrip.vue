<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyAction, CopyJobState } from '../copy/copy-job.ts'

import { useIsMobile } from '@nextcloud/vue/composables/useIsMobile'
import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import ProgressBar from './ProgressBar.vue'
import { COPY_ACTION, COPY_TONE } from '../copy/copy-job.ts'
import { t } from '../shared/l10n.ts'
import { useStripRoom } from '../shared/strip-room-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'

// A null default, as Vue casts a left-out boolean prop to false.
const props = withDefaults(defineProps<{
	/** The copy job the strip shows (MOVE-006.32). */
	job: CopyJobState
	/** A full-width bar and a bottom sheet; the screen width decides when null. */
	phone?: boolean | null
}>(), { phone: null })

const mobile = useIsMobile()
const phone = computed(() => props.phone ?? mobile.value)
const RING_LENGTH = 100

const phase = computed(() => props.job.phase.value)
const ended = computed(() => !props.job.active.value)
const shown = computed(() => phase.value !== null && !props.job.hidden.value)
const lines = computed(() => props.job.lines.value)
const strip = ref<HTMLElement | null>(null)
useStripRoom(strip, () => phone.value && shown.value)
const percent = computed(() => (props.job.progress.value.total === 0 ? 0 : RING_LENGTH * props.job.progress.value.done / props.job.progress.value.total))

const LABELS: Record<Exclude<CopyAction, typeof COPY_ACTION.RETRY>, () => string> = {
	stop: () => t('honeycomb', 'Stop'),
	hide: () => t('honeycomb', 'Hide'),
	open: () => t('honeycomb', 'Open folder'),
	undo: () => t('honeycomb', 'Undo'),
	close: () => t('honeycomb', 'Close'),
}

/** The last action leads unless it is *Hide*. */
const primary = (index: number) => index === props.job.actions.value.length - 1 && props.job.actions.value[index] !== COPY_ACTION.HIDE
</script>

<template>
	<template v-if="shown">
		<button
			v-if="!props.job.expanded.value"
			ref="strip"
			type="button"
			class="job-strip copy-strip"
			:class="[`job-strip--${props.job.tone.value}`, { 'job-strip--phone': phone }]"
			aria-expanded="false"
			:aria-label="`${lines[0]}. ${lines[1]}. ${t('honeycomb', 'Show details')}`"
			v-bind="tip(`${lines[0]}. ${lines[1]}. ${t('honeycomb', 'Show details')}`)"
			@click="props.job.open()">
			<span v-if="ended" class="job-strip__end" aria-hidden="true">
				<AppIcon :name="props.job.tone.value === COPY_TONE.OK ? 'check' : 'warn'" />
			</span>
			<svg
				v-else
				class="job-strip__ring"
				viewBox="0 0 36 36"
				aria-hidden="true">
				<circle
					class="job-strip__ring-track"
					cx="18"
					cy="18"
					r="15.9"
					pathLength="100" />
				<circle
					class="job-strip__ring-done"
					cx="18"
					cy="18"
					r="15.9"
					pathLength="100"
					:stroke-dasharray="`${percent} ${RING_LENGTH}`" />
			</svg>
			<span class="job-strip__text">
				<span class="job-strip__title">{{ lines[0] }}</span>
				<ProgressBar
					v-if="!ended"
					size="full"
					:label="lines[0]"
					:value="props.job.progress.value.done"
					:max="props.job.progress.value.total"
					:valueText="props.job.countText.value" />
				<span class="job-strip__detail">{{ lines[1] }}</span>
			</span>
			<AppIcon class="job-strip__chevron" name="up" />
		</button>
		<template v-else>
			<div v-if="phone" class="job-panel__scrim" @click="props.job.collapse()" />
			<section
				class="job-panel"
				:class="{ 'job-panel--phone': phone }"
				role="dialog"
				:aria-modal="phone ? 'true' : 'false'"
				:aria-label="lines[0]"
				@keydown.esc="props.job.collapse()">
				<header class="job-panel__head">
					<h2>{{ lines[0] }}</h2>
					<NcButton
						class="job-panel__collapse"
						variant="tertiary"
						:aria-label="t('honeycomb', 'Collapse')"
						v-bind="tip(t('honeycomb', 'Collapse'))"
						@click="props.job.collapse()">
						<template #icon>
							<AppIcon name="down" />
						</template>
					</NcButton>
				</header>
				<div class="job-panel__body">
					<div class="job-panel__count">
						{{ props.job.countText.value }}
					</div>
					<ProgressBar
						size="full"
						:label="lines[0]"
						:value="props.job.progress.value.done"
						:max="props.job.progress.value.total"
						:valueText="props.job.countText.value" />
					<div class="job-panel__sub">
						<span>{{ lines[1] }}</span>
					</div>
					<ul v-if="props.job.failed.value.length > 0" class="copy-strip__failed" :aria-label="t('honeycomb', 'Photos that failed')">
						<li v-for="photo in props.job.failed.value" :key="photo.id" class="job-panel__callout">
							<AppIcon name="warn" />
							<span>{{ photo.name }} · {{ photo.reason }}</span>
						</li>
					</ul>
				</div>
				<footer class="job-panel__footer">
					<template v-for="(action, index) in props.job.actions.value" :key="action">
						<BusyButton
							v-if="action === COPY_ACTION.RETRY"
							:busyLabel="t('honeycomb', 'Copying the failed photos again…')"
							:action="props.job.retry"
							v-bind="tip(t('honeycomb', 'Try again'))">
							{{ t('honeycomb', 'Try again') }}
						</BusyButton>
						<NcButton
							v-else
							:variant="primary(index) ? 'primary' : 'secondary'"
							v-bind="tip(LABELS[action]())"
							@click="props.job.act(action)">
							{{ LABELS[action]() }}
						</NcButton>
					</template>
				</footer>
			</section>
		</template>
	</template>
</template>

<style scoped src="./job-strip.css" />

<style scoped src="./job-panel.css" />

<style scoped>
.copy-strip__failed {
	display: grid;
	gap: var(--default-grid-baseline);
	margin: 0;
	padding: 0;
	list-style: none;
}

/* The strip stands above the bar at the foot of the page, and covers none of its buttons (MOVE-006.36). */
.copy-strip.job-strip {
	bottom: calc(16px + var(--honeycomb-bottom-inset, 0px));
}

.copy-strip.job-strip--phone {
	bottom: calc(8px + var(--honeycomb-bottom-inset, 0px));
}
</style>
