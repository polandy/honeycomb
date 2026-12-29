<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { DuplicateFile, DuplicateGroup } from '../logic/duplicates.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import BusyButton from './BusyButton.vue'
import DuplicateCopyCard from './DuplicateCopyCard.vue'
import { removeLabel, removingOffText } from '../duplicates/cleanup-text.ts'
import { copiesText, copyWhyText, detailSavesText, groupLine, tierText } from '../duplicates/duplicates-text.ts'
import { goes, isSuggested, isVersion, removedBytes, verdictOf } from '../logic/duplicates-choice.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	group: DuplicateGroup
	/** The indices of the copies to keep. */
	kept: readonly number[]
	previewUrl: (file: DuplicateFile) => string
	/** The server call of *Not duplicates*; its button is busy until it answered. */
	dismiss: () => Promise<unknown>
	/** Whether the kept choice may be cleaned up now: a cleanup exists and none runs (DUPLICATES-006). */
	removable?: boolean
	/** While the admin protects the originals no copy is removed (ADR 0079). */
	originalsProtected?: boolean
}>()

const emit = defineEmits<{
	back: []
	/** Keeps exactly this copy. */
	keepInstead: [index: number]
	/** Keeps a removed copy too, or removes a kept one. */
	toggle: [index: number]
	keepAll: []
	/** Asks to move the copies not kept to the trash bin; the page confirms first. */
	remove: []
}>()

const total = computed(() => props.group.copies.length)
const saved = computed(() => removedBytes(props.group, props.kept))
const removedCount = computed(() => (props.kept.length === 0 ? 0 : props.group.copies.filter((_copy, index) => goes(props.group, props.kept, index)).length))
const copies = computed(() => props.group.copies.map((copy, index) => {
	const suggested = isSuggested(props.group, index)
	return {
		copy,
		index,
		verdict: verdictOf(props.kept, index, copy.locked, copy.kept),
		suggested,
		choosable: !isVersion(copy),
		onlyKept: props.kept.length === 1 && props.kept[0] === index,
		why: copyWhyText(props.group, suggested),
	}
}))
</script>

<template>
	<section class="duplicate-detail" data-duplicate-detail :aria-label="t('honeycomb', 'Group')">
		<NcButton
			class="duplicate-detail__back"
			variant="tertiary"
			v-bind="tip(t('honeycomb', 'Duplicates'))"
			@click="emit('back')">
			<template #icon>
				<AppIcon name="back" />
			</template>
			{{ t('honeycomb', 'Duplicates') }}
		</NcButton>
		<h2 class="duplicate-detail__title">
			{{ tierText(props.group.tier) }}
		</h2>
		<p class="duplicate-detail__line">
			{{ copiesText(total) }} · {{ detailSavesText(saved) }}
		</p>
		<p class="duplicate-detail__reason" role="note">
			<AppIcon v-if="props.group.status !== 'clear'" name="warn" />
			{{ groupLine(props.group) }}
		</p>
		<p class="duplicate-detail__line">
			{{ t('honeycomb', 'Nothing is removed without your confirmation.') }}
		</p>
		<div class="duplicate-detail__copies">
			<DuplicateCopyCard
				v-for="each in copies"
				:key="each.index"
				:copy="each.copy"
				:index="each.index"
				:total="total"
				:verdict="each.verdict"
				:suggested="each.suggested"
				:why="each.why"
				:previewUrl="props.previewUrl">
				<NcButton v-if="each.verdict === 'keep' && !each.onlyKept && each.copy.kept === null" v-bind="tip(t('honeycomb', 'Remove this copy'))" @click="emit('toggle', each.index)">
					{{ t('honeycomb', 'Remove this copy') }}
				</NcButton>
				<NcButton
					v-else-if="each.choosable && props.kept.length === 0"
					variant="primary"
					v-bind="tip(t('honeycomb', 'Keep this one'))"
					@click="emit('keepInstead', each.index)">
					{{ t('honeycomb', 'Keep this one') }}
				</NcButton>
				<template v-else-if="each.choosable && each.verdict !== 'keep'">
					<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Keep this one instead'))" @click="emit('keepInstead', each.index)">
						{{ t('honeycomb', 'Keep this one instead') }}
					</NcButton>
					<NcButton v-bind="tip(t('honeycomb', 'Keep this one too'))" @click="emit('toggle', each.index)">
						{{ t('honeycomb', 'Keep this one too') }}
					</NcButton>
				</template>
			</DuplicateCopyCard>
		</div>
		<div class="duplicate-detail__actions">
			<p v-if="props.originalsProtected" class="duplicate-detail__line" data-duplicate-removing-off>
				{{ removingOffText() }}
			</p>
			<NcButton
				v-else-if="removedCount > 0"
				variant="primary"
				data-duplicate-remove
				v-bind="blockedTip(removeLabel(removedCount), props.removable ? null : t('honeycomb', 'This group cannot be cleaned up now'))"
				@click="emit('remove')">
				{{ removeLabel(removedCount) }}
			</NcButton>
			<BusyButton :busyLabel="t('honeycomb', 'Marking…')" :action="props.dismiss" v-bind="tip(t('honeycomb', 'Not duplicates'))">
				{{ t('honeycomb', 'Not duplicates') }}
			</BusyButton>
			<NcButton v-bind="tip(t('honeycomb', 'Keep all'))" @click="emit('keepAll')">
				{{ t('honeycomb', 'Keep all') }}
			</NcButton>
		</div>
	</section>
</template>

<style scoped>
.duplicate-detail {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: 0;
}

.duplicate-detail__title,
.duplicate-detail__line,
.duplicate-detail__reason {
	margin: 0;
}

.duplicate-detail__line {
	color: var(--color-text-maxcontrast);
}

.duplicate-detail__reason {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	font-weight: bold;
}

.duplicate-detail__copies {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.duplicate-detail__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
