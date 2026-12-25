<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CullRaws, RawChoice } from '../logic/cull-raws.ts'
import type { SessionNumbers } from '../logic/cull-session.ts'

import { computed, ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ConfirmDialog from './ConfirmDialog.vue'
import DeleteStats from './DeleteStats.vue'
import FlagSplitBar from './FlagSplitBar.vue'
import { pageUrl } from '../folders/navigation-items.ts'
import { offersRaws, RAW_CHOICE, rawsChoiceMissing } from '../logic/cull-raws.ts'
import { formatDuration, formatFileSize, formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'
import { cardMarkDoneText, cardRawsRejectedText, cardRawsStayText, cardRawsText } from '../trash/raws-text.ts'

const props = defineProps<{
	numbers: SessionNumbers
	/** Whether the cull's one folder may be marked done here (FOLDERS-008.8). */
	markable?: boolean
	/** The rejected photos of the folder set that *Review n rejects* leads to; none offers no review. */
	rejects?: number
	/** What *Remove RAWs* would take of the open folder; the card asks about it where it offers *Mark folder done* (FOLDERS-008.26). */
	raws?: CullRaws
	/** Whether the originals are protected: the card then names it and removes no RAW (FOLDERS-008.32). */
	originalsProtected?: boolean
}>()

const emit = defineEmits<{
	close: []
	/** Mark the folder done with the RAW choice, null where the card asked none; the card closes as by *Done*. */
	markDone: [choice: RawChoice | null]
	/** Open the summary of the RAWs; the card comes back after it (FOLDERS-008.33). */
	reviewRaws: []
	/** Open the reject review; the card closes. */
	reviewRejects: []
}>()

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

const choice = ref<RawChoice | null>(null)
const hasRaws = computed(() => markable.value && props.raws !== undefined && offersRaws(props.raws))
/** Whether the RAW section asks for a choice: unprotected originals with a RAW to remove. */
const offered = computed(() => hasRaws.value && props.originalsProtected !== true)
const locked = computed(() => hasRaws.value && props.originalsProtected === true)
const waiting = computed(() => rawsChoiceMissing(offered.value, choice.value))
const primaryLabel = computed(() => cardMarkDoneText(offered.value ? choice.value : null))
const rawsText = computed(() => (props.raws === undefined ? '' : cardRawsText(props.raws.photos, props.raws.bytes)))
const staysText = computed(() => (props.raws === undefined ? null : cardRawsStayText(props.raws.kept, props.raws.rawOnly)))
const rejectedText = computed(() => (props.raws !== undefined && props.raws.rejected > 0 && rejects.value > 0 ? cardRawsRejectedText(props.raws.rejected) : null))
const CHOICES: readonly { choice: RawChoice, label: string }[] = [
	{ choice: RAW_CHOICE.remove, label: t('honeycomb', 'Remove RAWs') },
	{ choice: RAW_CHOICE.keep, label: t('honeycomb', 'Keep all RAWs') },
	{ choice: RAW_CHOICE.later, label: t('honeycomb', 'Decide later') },
]

/** Asks for the mark, then closes. */
function markDone() {
	emit('markDone', offered.value ? choice.value : null)
	emit('close')
}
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
		closable
		@cancel="emit('close')"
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
		<section v-if="offered" class="cull-finished__raws" :aria-label="t('honeycomb', 'RAWs of this folder')">
			<p class="cull-finished__raws-line">
				<strong>{{ rawsText }}</strong>
				<span v-if="staysText"> · {{ staysText }}</span>
			</p>
			<p v-if="rejectedText" class="cull-finished__line">
				{{ rejectedText }}
				<NcButton
					variant="tertiary"
					v-bind="tip(t('honeycomb', 'Delete rejected…'))"
					@click="reviewRejects">
					{{ t('honeycomb', 'Delete rejected…') }}
				</NcButton>
			</p>
			<fieldset class="cull-finished__choices">
				<legend class="hidden-visually">
					{{ t('honeycomb', 'What to do with the RAWs') }}
				</legend>
				<NcCheckboxRadioSwitch
					v-for="each in CHOICES"
					:key="each.choice"
					v-model="choice"
					type="radio"
					name="cull-finished-raws"
					:value="each.choice"
					v-bind="tip(each.label)">
					{{ each.label }}
				</NcCheckboxRadioSwitch>
			</fieldset>
			<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Review photos…'))" @click="emit('reviewRaws')">
				{{ t('honeycomb', 'Review photos…') }}
			</NcButton>
		</section>
		<p v-else-if="locked" class="cull-finished__line cull-finished__lock">
			{{ t('honeycomb', 'Originals are protected: RAWs stay.') }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" :href="pageUrl('statistics')" v-bind="tip(t('honeycomb', 'Statistics'), undefined, true)">
				{{ t('honeycomb', 'Statistics') }}
			</NcButton>
			<NcButton
				v-if="rejects > 0"
				:variant="markable ? 'secondary' : 'primary'"
				v-bind="tip(n('honeycomb', 'Review %n reject', 'Review %n rejects', rejects))"
				@click="reviewRejects">
				{{ n('honeycomb', 'Review %n reject', 'Review %n rejects', rejects) }}
			</NcButton>
			<NcButton
				v-if="markable"
				variant="primary"
				v-bind="blockedTip(primaryLabel, waiting ? t('honeycomb', 'Still running') : null)"
				@click="markDone">
				{{ primaryLabel }}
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
.cull-finished__raws {
	margin-block: calc(2 * var(--default-grid-baseline));
	padding-block-start: calc(2 * var(--default-grid-baseline));
	border-block-start: 1px solid var(--color-border);
}

.cull-finished__raws-line {
	margin-block-end: var(--default-grid-baseline);
}

.cull-finished__choices {
	margin: 0;
	padding: 0;
	border: 0;
}
</style>
