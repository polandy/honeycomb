<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { StripJob } from '../shared/jobs.ts'
import type { DeleteJob } from '../trash/delete-job.ts'

import { useIsMobile } from '@nextcloud/vue/composables/useIsMobile'
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import JobPanel from './JobPanel.vue'
import ProgressBar from './ProgressBar.vue'
import { t } from '../shared/l10n.ts'
import { useStripRoom } from '../shared/strip-room-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { countText } from '../trash/delete-job-text.ts'
import { cannotDeleteTitleText, permanentTitleText } from '../trash/rejects-text.ts'

// A null default, as Vue casts a left-out boolean prop to false.
const props = withDefaults(defineProps<{
	/** The background job the strip shows: a delete (DELETE-005.23) or a paste (EDIT-006.12). */
	job: DeleteJob | StripJob
	/** A full-width bar and a bottom sheet; the screen width decides when null. */
	phone?: boolean | null
	/** Where the warning opens, e.g. inside the loupe; the page body by default. */
	container?: string | undefined
}>(), { phone: null, container: undefined })

const mobile = useIsMobile()
const phone = computed(() => props.phone ?? mobile.value)
const RING_LENGTH = 100

const phase = computed(() => props.job.phase.value)
const ended = computed(() => phase.value === 'done' || phase.value === 'partial' || phase.value === 'stopped' || phase.value === 'failed' || phase.value === 'restored')
const stripShown = computed(() => phase.value !== null && !props.job.hidden.value && !props.job.expanded.value)
const lines = computed(() => props.job.lines.value)
const progress = computed(() => props.job.progress.value)
const percent = computed(() => (progress.value.total === 0 ? 0 : RING_LENGTH * progress.value.done / progress.value.total))
const asking = computed(() => props.job.asking.value)
/** Whether the files may go for good; off, the warning only names them (DELETE-002.39). */
const allowed = computed(() => props.job.permanentDelete?.() ?? true)
const askingTitle = computed(() => (allowed.value ? permanentTitleText(asking.value?.length ?? 0) : cannotDeleteTitleText(asking.value?.length ?? 0)))

const strip = ref<HTMLElement | null>(null)
useStripRoom(strip, () => phone.value && phase.value !== null && !props.job.hidden.value)
</script>

<template>
	<button
		v-if="stripShown"
		ref="strip"
		type="button"
		class="job-strip"
		:class="[`job-strip--${props.job.tone.value}`, { 'job-strip--phone': phone }]"
		aria-expanded="false"
		:aria-label="`${lines[0]}. ${lines[1]}. ${t('honeycomb', 'Show details')}`"
		v-bind="tip(`${lines[0]}. ${lines[1]}. ${t('honeycomb', 'Show details')}`)"
		@click="props.job.open()">
		<span v-if="ended" class="job-strip__end" aria-hidden="true">
			<AppIcon :name="props.job.tone.value === 'ok' ? 'check' : 'warn'" />
		</span>
		<svg
			v-else
			class="job-strip__ring"
			:class="{ 'job-strip__ring--spin': phase === 'checking' }"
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
			<span class="job-strip__title">{{ `${lines[0]} ` }}</span>
			<ProgressBar
				v-if="!ended"
				size="full"
				:label="lines[0]"
				:value="progress.done"
				:max="progress.total"
				:valueText="countText(progress.done, progress.total)" />
			<span class="job-strip__detail">{{ lines[1] }}</span>
		</span>
		<AppIcon class="job-strip__chevron" name="up" />
	</button>
	<JobPanel v-if="phase !== null && props.job.expanded.value" :job="props.job" :phone="phone" />
	<ConfirmDialog
		v-if="asking !== null"
		:title="askingTitle"
		:confirmLabel="allowed ? t('honeycomb', 'Delete permanently') : t('honeycomb', 'Close')"
		:danger="allowed"
		:focusCancel="allowed"
		:cancel="allowed"
		:container="props.container"
		@cancel="props.job.answerPermanent(false)"
		@confirm="props.job.answerPermanent(allowed)">
		<p v-if="allowed">
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files. Deleted, they cannot be restored.') }}
		</p>
		<p v-else>
			{{ t('honeycomb', 'The Nextcloud trash bin cannot keep these files.') }} {{ t('honeycomb', 'Permanent deletion is turned off by the administrator.') }}
		</p>
		<ul class="job-strip__files" :aria-label="t('honeycomb', 'Files to delete permanently')">
			<li v-for="file in asking" :key="file.name">
				{{ file.name }} · {{ file.reason }}
			</li>
		</ul>
	</ConfirmDialog>
</template>

<style scoped src="./job-strip.css" />
