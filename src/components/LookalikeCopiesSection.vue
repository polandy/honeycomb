<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { LookalikeCopies, LookalikeCopy } from '../logic/lookalike-group.ts'
import type { LookalikeRemovalView } from '../loupe/use-lookalike-cleanup.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import DuplicateCopyCard from './DuplicateCopyCard.vue'
import DuplicatesCleanupCard from './DuplicatesCleanupCard.vue'
import DuplicatesConfirm from './DuplicatesConfirm.vue'
import { removeLabel, removingOffText } from '../duplicates/cleanup-text.ts'
import { copyWhyText } from '../duplicates/duplicates-text.ts'
import { lockWithoutModuleText } from '../duplicates/folder-pairs-text.ts'
import { isSuggested, keptCopies, VERDICT, verdictOf } from '../logic/duplicates-choice.ts'
import { suggestedRemoval } from '../logic/duplicates-cleanup.ts'
import { otherCopies } from '../logic/lookalike-group.ts'
import { formatNumber, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { ROVING_ITEM, useRovingFocus } from '../shared/roving-focus.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	copies: LookalikeCopies
	/** The file id of the shown photo's lead, its own row. */
	lead: number
	previewOf: (fileId: number, etag: string) => string
	/** Moving the copies to the trash bin; null shows the rows only. */
	removal: LookalikeRemovalView | null
	/** Where its dialogs open: inside the loupe, which covers the page. */
	container?: string | undefined
}>()

const emit = defineEmits<{
	/** *Move n copies to trash…*: asks about the copies marked *Remove* (LOUPE-005.19). */
	askRemove: [copies: LookalikeCopies]
	cancelRemove: []
	confirmRemove: []
	/** *Open in Selection folders* on a locked copy's folder (LOUPE-005.25). */
	openSelectionFolder: [folder: { folderId: number, path: string }]
}>()

const ROVING = { [ROVING_ITEM]: '' }
const copyFocus = useRovingFocus()

/** Each copy with its verdict as Duplicates gives it, the shown photo's marked. */
const rows = computed(() => {
	const kept = keptCopies(props.copies, undefined)
	return props.copies.copies.map((copy, index) => {
		const suggested = isSuggested(props.copies, index)
		return { copy, index, suggested, verdict: verdictOf(kept, index, copy.locked, copy.kept), why: copyWhyText(props.copies, suggested), shown: copy.lead === props.lead }
	})
})
const removedCount = computed(() => suggestedRemoval(props.copies)?.removed.length ?? 0)

/** Why the copies cannot be moved; null when they can. */
const removeBlocked = computed(() => {
	if (props.removal?.allowed !== true) {
		return t('honeycomb', 'This group cannot be cleaned up now')
	}
	return removedCount.value === 0 ? t('honeycomb', 'No copy is marked Remove') : null
})

/** Hands a locked copy's folder to *Selection folders*. */
function handOff(copy: LookalikeCopy): void {
	if (copy.folderId !== null) {
		emit('openSelectionFolder', { folderId: copy.folderId, path: copy.folder })
	}
}
</script>

<template>
	<section class="lookalike-copies" data-lookalike-copies>
		<h3>{{ t('honeycomb', 'Copies ({count})', { count: formatNumber(otherCopies(props.copies)) }, undefined, PLAIN_TEXT) }}</h3>
		<div class="lookalike-copies__rows" @keydown="copyFocus.onKeydown">
			<DuplicateCopyCard
				v-for="each in rows"
				:key="each.index"
				v-bind="ROVING"
				:tabindex="copyFocus.tabindex(each.index)"
				:copy="each.copy"
				:index="each.index"
				:total="rows.length"
				:verdict="each.verdict"
				:suggested="each.suggested"
				:why="each.why"
				:kind="each.copy.kind"
				:mark="each.shown ? t('honeycomb', 'This photo') : undefined"
				:previewUrl="(file) => props.previewOf(file.fileId, file.etag)">
				<template v-if="props.removal !== null && each.verdict === VERDICT.LOCKED">
					<NcButton
						v-if="props.removal.handOff && each.copy.folderId !== null"
						:tabindex="copyFocus.tabindex(each.index)"
						data-open-selection-folder
						v-bind="tip(t('honeycomb', 'Open in Selection folders'))"
						@click="handOff(each.copy)">
						{{ t('honeycomb', 'Open in Selection folders') }}
					</NcButton>
					<p v-else class="lookalike-copies__note">
						{{ lockWithoutModuleText() }}
					</p>
				</template>
			</DuplicateCopyCard>
		</div>
		<template v-if="props.removal !== null">
			<p v-if="props.removal.originalsProtected" class="lookalike-copies__note" data-lookalike-removing-off>
				{{ removingOffText() }}
			</p>
			<div v-else class="lookalike-copies__actions">
				<NcButton
					variant="error"
					data-lookalike-remove
					v-bind="blockedTip(removeLabel(removedCount), removeBlocked)"
					@click="emit('askRemove', props.copies)">
					{{ removeLabel(removedCount) }}
				</NcButton>
			</div>
			<DuplicatesCleanupCard v-if="props.removal.cleanup !== null" :cleanup="props.removal.cleanup" :container="props.container" />
			<DuplicatesConfirm
				v-if="props.removal.confirming !== null && props.removal.readMerges !== null"
				:removals="[props.removal.confirming]"
				:readMerges="props.removal.readMerges"
				:writeFlagsToXmp="props.removal.writeFlagsToXmp"
				:container="props.container"
				@cancel="emit('cancelRemove')"
				@confirm="emit('confirmRemove')" />
		</template>
	</section>
</template>

<style scoped>
.lookalike-copies,
.lookalike-copies__rows {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: 0;
}

.lookalike-copies h3,
.lookalike-copies p {
	margin: 0;
}

.lookalike-copies__note {
	color: var(--color-text-maxcontrast);
}

.lookalike-copies__actions {
	display: flex;
	flex-wrap: wrap;
	gap: calc(2 * var(--default-grid-baseline));
}
</style>
