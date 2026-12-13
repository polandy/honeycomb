<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SessionNumbers } from '../logic/cull-session.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import FlagSplitBar from './FlagSplitBar.vue'
import { pageUrl } from '../folders/navigation-items.ts'
import { formatDuration, formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	numbers: SessionNumbers
	/** Whether the cull's one folder may be marked done here (FOLDERS-008.8). */
	markable?: boolean
	/** The rejected photos of the folder set that *Review n rejects* leads to; none offers no review. */
	rejects?: number
}>()

const emit = defineEmits<{
	close: []
	/** Mark the folder done; the card closes as by *Done*. */
	markDone: []
	/** Open the reject review; the card closes. */
	reviewRejects: []
}>()

/** Asks for the mark, then closes. */
function markDone() {
	emit('markDone')
	emit('close')
}

/** Opens the reject review, then closes. */
function reviewRejects() {
	emit('reviewRejects')
	emit('close')
}

/** Whether *Mark folder done* is offered: only where every photo is decided. */
const markable = computed(() => props.markable === true && props.numbers.undecided === 0)

/** Rounds pictures a minute to one decimal. */
const RATE_STEPS = 10

const decided = computed(() => n('honeycomb', '%n photo decided', '%n photos decided', props.numbers.decided, undefined, PLAIN_TEXT))
const counts = computed(() => ({ rejected: props.numbers.rejected, unflagged: props.numbers.unflagged, picked: props.numbers.picked }))
const rejects = computed(() => props.rejects ?? 0)
const stats = computed(() => [
	{ value: formatNumber(props.numbers.trashed), label: t('honeycomb', 'Moved to the trash bin') },
	{ value: formatNumber(props.numbers.deleted), label: t('honeycomb', 'Deleted for good') },
	{ value: formatNumber(props.numbers.sidecarsCreated), label: t('honeycomb', 'Sidecars created') },
	{ value: formatNumber(props.numbers.sidecarsUpdated), label: t('honeycomb', 'Sidecars updated') },
])
const freed = computed(() => t('honeycomb', '{size} freed', { size: formatFileSize(props.numbers.freedBytes) }, undefined, PLAIN_TEXT))
const beforeAfter = computed(() => {
	const { before, after } = props.numbers
	return n('honeycomb', 'Before %n photo · {size} → after {after} · {afterSize}', 'Before %n photos · {size} → after {after} · {afterSize}', before.pictures, {
		size: formatFileSize(before.bytes),
		after: formatNumber(after.pictures),
		afterSize: formatFileSize(after.bytes),
	}, PLAIN_TEXT)
})
const activeTime = computed(() => {
	const { activeMs, perMinute } = props.numbers
	const duration = formatDuration(activeMs)
	return perMinute === null
		? t('honeycomb', 'Active time {duration}', { duration }, undefined, PLAIN_TEXT)
		: t('honeycomb', 'Active time {duration} · {rate} photos a minute', { duration, rate: formatNumber(Math.round(perMinute * RATE_STEPS) / RATE_STEPS) }, undefined, PLAIN_TEXT)
})
</script>

<template>
	<ConfirmDialog
		:title="t('honeycomb', 'Cull finished')"
		:confirmLabel="t('honeycomb', 'Close')"
		:secondary="markable || rejects > 0"
		@confirm="emit('close')">
		<p class="cull-finished__decided">
			{{ decided }}
		</p>
		<FlagSplitBar :counts="counts" rate />
		<DeleteStats :stats="stats" tiles />
		<p v-if="props.numbers.freedBytes > 0" class="cull-finished__line">
			{{ freed }}
		</p>
		<p class="cull-finished__line">
			{{ beforeAfter }}
		</p>
		<p class="cull-finished__line">
			{{ activeTime }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" :href="pageUrl('statistics')">
				{{ t('honeycomb', 'Statistics') }}
			</NcButton>
			<NcButton v-if="rejects > 0" :variant="markable ? 'secondary' : 'primary'" @click="reviewRejects">
				{{ n('honeycomb', 'Review %n reject', 'Review %n rejects', rejects) }}
			</NcButton>
			<NcButton v-if="markable" variant="primary" @click="markDone">
				{{ t('honeycomb', 'Mark folder done') }}
			</NcButton>
		</template>
	</ConfirmDialog>
</template>

<style scoped>
.cull-finished__decided {
	font-size: 1.4em;
	font-weight: bold;
}

.cull-finished__line {
	margin-block-end: var(--default-grid-baseline);
	color: var(--color-text-maxcontrast);
}
</style>
