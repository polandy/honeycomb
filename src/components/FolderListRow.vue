<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderRow } from '../logic/folder-row.ts'

import { computed, useId, useTemplateRef } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import FolderCover from './FolderCover.vue'
import FolderSize from './FolderSize.vue'
import { imageUrl } from '../api/index.ts'
import { doneText, newBadgeText, photosText, reasonText, splitText, undecidedText } from '../folders/folders-text.ts'
import { markDoneTip } from '../folders/grid-done-text.ts'
import { coverPictures, folderName, isComplete, isRateable, newCount, percent } from '../logic/folder-row.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { rawBadgeText } from '../trash/raws-text.ts'

const props = withDefaults(defineProps<{
	row: FolderRow
	/** The largest listed folder's bytes, the full width of the size bar. */
	largest: number
	/** Shown in place of the folder's name, as a chain's names or *Photos directly in* (FOLDERS-009). */
	label?: string | undefined
	/** The parent line, the parent's path when left out; empty hides it. */
	parent?: string | undefined
	/** The grey row *Photos directly in* of a level (FOLDERS-009.8). */
	own?: boolean
	/** Whether this row holds the one filled button of the list (FOLDERS-007.24). */
	lead?: boolean
	/** Whether the card opens a level, where a click on it does not cull. */
	opensLevel?: boolean
	/** Whether the folder's *Mark done* write runs (FOLDERS-008.23). */
	busy?: boolean
	/** Whether the done folder shows its RAWs to decide with *RAWs…* (FOLDERS-007.35). */
	raws?: boolean
}>(), { label: undefined, parent: undefined })

const emit = defineEmits<{
	cull: []
	menu: []
	/** Mark the open folder done without a dialog (FOLDERS-008.1, .2). */
	markDone: []
	/** Cull the done folder's new photos (FOLDERS-008.7). */
	cullNew: []
	/** Review the RAWs of the done folder (DELETE-006.8). */
	raws: []
}>()

const name = computed(() => props.label ?? folderName(props.row))
const nameId = useId()
const parent = computed(() => props.parent ?? (props.row.path.slice(0, -folderName(props.row).length - 1) || '/'))
const rateable = computed(() => isRateable(props.row))
const open = computed(() => props.row.done === null)
/** An open folder the user may rate with photos left to decide offers *Cull* (FOLDERS-007.11). */
const cullable = computed(() => open.value && rateable.value && props.row.undecided > 0)
/** An open folder the user may rate with photos offers *Mark done*: quiet beside *Cull*, in its place once complete (FOLDERS-008.1, .2). */
const markable = computed(() => open.value && rateable.value && props.row.photos > 0)
const cullableNew = computed(() => !open.value && rateable.value && newCount(props.row) > 0)
const buttonVariant = computed(() => (props.lead ? 'primary' : 'secondary'))
const markVariant = computed(() => (cullable.value ? 'tertiary' : buttonVariant.value))
const more = useTemplateRef<InstanceType<typeof NcButton>>('more')
const split = computed(() => ([['picked', props.row.picked], ['undecided', props.row.undecided], ['rejected', props.row.rejected]] as const)
	.map(([kind, count]) => ({ kind, width: `${percent(count, props.row.photos)}%` })))

/** Culls on a click outside the card's controls: the open folder's photos, or the done folder's new ones (FOLDERS-007.24). */
function clickCard(event: MouseEvent) {
	if (props.opensLevel || (event.target as Element).closest('button, a, input')) {
		return
	}
	if (cullable.value) {
		emit('cull')
	} else if (cullableNew.value) {
		emit('cullNew')
	}
}

/** Focuses the row's *More*, where a done change leaves the focus (FOLDERS-008.3). */
function focus() {
	(more.value?.$el as HTMLElement | undefined)?.focus()
}

defineExpose({ focus })
</script>

<template>
	<article
		class="folder-row"
		:class="{ 'folder-row--done': !open, 'folder-row--own': props.own, 'folder-row--go': !props.opensLevel && (cullable || cullableNew) }"
		:aria-labelledby="nameId"
		@click="clickCard">
		<FolderCover
			class="folder-row__cover"
			:previews="coverPictures(props.row)"
			:done="!open"
			:imageUrl="imageUrl" />
		<div class="folder-row__head">
			<span :id="nameId" class="folder-row__name" translate="no">{{ name }}</span>
			<span v-if="parent !== ''" class="folder-row__parent" translate="no">{{ parent }}</span>
		</div>
		<FolderSize class="folder-row__size" :bytes="props.row.bytes" :largest="props.largest" />
		<div class="folder-row__counts">
			<span>{{ photosText(props.row.photos) }}</span>
			<span v-if="open && props.row.undecided > 0">{{ undecidedText(props.row.undecided) }}</span>
		</div>
		<div class="folder-row__meta">
			<div class="folder-row__split" role="img" :aria-label="splitText(props.row)">
				<span
					v-for="part in split"
					:key="part.kind"
					:class="`folder-row__split-${part.kind}`"
					:style="{ width: part.width }" />
			</div>
			<p class="folder-row__state">
				<template v-if="!open">
					<span v-if="newBadgeText(props.row) !== null" class="folder-row__badge">{{ newBadgeText(props.row) }}</span>
					<span class="folder-row__badge">{{ doneText(props.row) }}</span>
					<span v-if="props.raws" class="folder-row__badge">{{ rawBadgeText(props.row.rawRemovable ?? 0, props.row.rawRemovableBytes ?? 0) }}</span>
				</template>
				<span v-else-if="rateable && isComplete(props.row)">{{ t('honeycomb', 'Complete · not marked done') }}</span>
				<template v-else>
					<span v-if="!rateable" class="folder-row__badge">{{ t('honeycomb', 'Read-only') }}</span>
					<span>{{ reasonText(props.row) }}</span>
				</template>
			</p>
		</div>
		<div class="folder-row__actions">
			<BusyButton
				v-if="markable"
				class="folder-row__mark-done"
				:variant="markVariant"
				:busy="props.busy"
				:busyLabel="t('honeycomb', 'Marking…')"
				:aria-label="t('honeycomb', 'Mark done: {name}', { name }, undefined, PLAIN_TEXT)"
				:aria-description="cullable ? markDoneTip(props.row.undecided) : undefined"
				v-bind="tip(t('honeycomb', 'Mark done: {name}', { name }, undefined, PLAIN_TEXT))"
				@click="emit('markDone')">
				{{ t('honeycomb', 'Mark done') }}
			</BusyButton>
			<NcButton
				v-if="cullable"
				class="folder-row__cull"
				:variant="buttonVariant"
				:aria-label="t('honeycomb', 'Cull {name}', { name }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'Cull {name}', { name }, undefined, PLAIN_TEXT))"
				@click="emit('cull')">
				{{ t('honeycomb', 'Cull') }}
			</NcButton>
			<NcButton
				v-if="cullableNew"
				class="folder-row__cull-new"
				:variant="buttonVariant"
				:aria-label="t('honeycomb', 'Cull new in {name}', { name }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'Cull new in {name}', { name }, undefined, PLAIN_TEXT))"
				@click="emit('cullNew')">
				{{ t('honeycomb', 'Cull new') }}
			</NcButton>
			<NcButton
				v-if="props.raws"
				class="folder-row__raws"
				variant="tertiary"
				:aria-label="t('honeycomb', 'RAWs of {name}…', { name }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'RAWs of {name}…', { name }, undefined, PLAIN_TEXT))"
				@click="emit('raws')">
				{{ t('honeycomb', 'RAWs…') }}
			</NcButton>
			<NcButton
				ref="more"
				variant="tertiary"
				:aria-label="t('honeycomb', 'More for {name}', { name }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'More for {name}', { name }, undefined, PLAIN_TEXT))"
				@click="emit('menu')">
				<template #icon>
					<AppIcon name="more" />
				</template>
			</NcButton>
			<slot />
		</div>
	</article>
</template>

<style scoped src="./folder-row.css" />

<style scoped src="./folder-split.css" />
