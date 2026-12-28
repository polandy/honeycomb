<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ResultCard } from '../folder-state.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { copiesNoteText, moveIntoTripText, resolvedTitleText, resultFactsText, selectionOnlyNoteText, showStayedText } from '../selection-folders-move-text.ts'
import { noTagsToRemoveText, nothingToTrashText, staysText, stillRunningText } from '../selection-folders-step-text.ts'
import { removeTagsText, scanAgainText } from '../selection-folders-text.ts'

const props = defineProps<{
	card: ResultCard
	/** The admin protects the originals: no move (SELFOLDERS-006.9). */
	originalsProtected: boolean
	/** A run is busy. */
	busy: boolean
	/** Tags of step 1 are on photos of the ticked folders. */
	removable: boolean
	/** The list shows only the folders with photos left. */
	stayedOnly: boolean
}>()

const emit = defineEmits<{
	move: []
	untag: []
	showStayed: []
	scanAgain: []
}>()

/** Why nothing may start now; null when it may. */
const blocked = computed(() => (props.busy ? stillRunningText() : null))
const untagBlocked = computed(() => blocked.value ?? (props.removable ? null : noTagsToRemoveText()))
</script>

<template>
	<section class="result-card" data-result-card>
		<h3 class="result-card__title" data-result-title>
			{{ resolvedTitleText(props.card.folders) }}
		</h3>
		<p class="result-card__facts" data-result-facts>
			{{ resultFactsText(props.card.tagged, props.card.trashed, props.card.stayed) }}
		</p>
		<p v-if="props.card.nothingToTrash > 0" class="result-card__facts" data-nothing-to-trash>
			{{ nothingToTrashText(props.card.nothingToTrash) }}. {{ staysText(props.card.stays) }}
		</p>
		<template v-if="props.card.selectionOnly + props.card.copies > 0 && !props.originalsProtected">
			<p v-if="props.card.selectionOnly > 0" class="result-card__note" data-result-note>
				{{ selectionOnlyNoteText(props.card.selectionOnly) }}
			</p>
			<p v-if="props.card.copies > 0" class="result-card__note" data-copies-note>
				{{ copiesNoteText(props.card.copies) }}
			</p>
			<NcButton variant="primary" v-bind="blockedTip(moveIntoTripText(), blocked)" @click="emit('move')">
				{{ moveIntoTripText() }}
			</NcButton>
		</template>
		<div class="result-card__links">
			<NcButton variant="tertiary" v-bind="blockedTip(removeTagsText(), untagBlocked)" @click="emit('untag')">
				{{ removeTagsText() }}
			</NcButton>
			<NcButton
				variant="tertiary"
				:pressed="props.stayedOnly"
				v-bind="tip(showStayedText())"
				@click="emit('showStayed')">
				{{ showStayedText() }}
			</NcButton>
			<NcButton variant="tertiary" v-bind="blockedTip(scanAgainText(), blocked)" @click="emit('scanAgain')">
				{{ scanAgainText() }}
			</NcButton>
		</div>
	</section>
</template>

<style scoped>
.result-card {
	display: grid;
	justify-items: start;
	gap: 8px;
	padding: 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
}

.result-card__title,
.result-card__facts,
.result-card__note {
	margin: 0;
}

.result-card__facts,
.result-card__note {
	color: var(--color-text-maxcontrast);
}

.result-card__links {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}
</style>
