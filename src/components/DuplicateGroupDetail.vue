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
import PathText from './PathText.vue'
import { removeLabel, removingOffText } from '../duplicates/cleanup-text.ts'
import { copiesText, copyRowName, copyWhyText, detailSavesText, groupLine, pixelsText, tierText, verdictText } from '../duplicates/duplicates-text.ts'
import { copyBytes, goes, removedBytes, verdictOf } from '../logic/duplicates-choice.ts'
import { leadFile } from '../logic/duplicates.ts'
import { formatFileSize, t } from '../shared/l10n.ts'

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

const VERDICT_ICONS = { keep: 'check', remove: 'close', undecided: 'info', locked: 'lock' } as const
const total = computed(() => props.group.copies.length)
const saved = computed(() => removedBytes(props.group, props.kept))
const removedCount = computed(() => (props.kept.length === 0 ? 0 : props.group.copies.filter((_copy, index) => goes(props.group, props.kept, index)).length))
const copies = computed(() => props.group.copies.map((copy, index) => {
	const suggested = props.group.keeper === index && props.group.status === 'clear'
	const lead = leadFile(copy)
	return {
		copy,
		index,
		lead,
		verdict: verdictOf(props.kept, index, copy.locked),
		suggested,
		onlyKept: props.kept.length === 1 && props.kept[0] === index,
		path: pathOf(copy.folder, lead?.name ?? ''),
		why: copyWhyText(props.group, suggested),
	}
}))

/** The path of a copy's lead file. */
function pathOf(folder: string, name: string): string {
	return folder === '' ? name : `${folder}/${name}`
}

/** The pixels, size, files, rating, flag and tags of a copy, as label and value pairs. */
function facts(index: number): { label: string, value: string }[] {
	const copy = props.group.copies[index]!
	return [
		{ label: t('honeycomb', 'Pixels'), value: pixelsText(copy.width, copy.height) },
		{ label: t('honeycomb', 'Size'), value: formatFileSize(copyBytes(copy)) },
		{ label: t('honeycomb', 'Files'), value: copy.files.map((file) => file.name).join(' + ') },
		{ label: t('honeycomb', 'Rating'), value: copy.rating ? '★'.repeat(copy.rating) : t('honeycomb', 'none') },
		{ label: t('honeycomb', 'Flag'), value: copy.flag === 'picked' ? t('honeycomb', 'Picked') : copy.flag === 'rejected' ? t('honeycomb', 'Rejected') : t('honeycomb', 'no flag') },
		{ label: t('honeycomb', 'Tags'), value: copy.tags.length > 0 ? copy.tags.join(', ') : t('honeycomb', 'none') },
	]
}
</script>

<template>
	<section class="duplicate-detail" data-duplicate-detail :aria-label="t('honeycomb', 'Group')">
		<NcButton class="duplicate-detail__back" variant="tertiary" @click="emit('back')">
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
			<article
				v-for="each in copies"
				:key="each.index"
				class="duplicate-copy"
				:class="`duplicate-copy--${each.verdict}`"
				:data-duplicate-copy="each.index"
				:data-verdict="each.verdict"
				:aria-label="copyRowName(each.index + 1, total, each.path, verdictText(each.verdict))">
				<img
					v-if="each.lead !== null"
					class="duplicate-copy__pic"
					:src="props.previewUrl(each.lead)"
					alt=""
					loading="lazy">
				<h3 class="duplicate-copy__name">
					<PathText :path="each.path" />
				</h3>
				<p class="duplicate-copy__verdict">
					<AppIcon :name="VERDICT_ICONS[each.verdict]" />
					{{ verdictText(each.verdict) }}
					<span v-if="each.suggested" class="duplicate-copy__chip">{{ t('honeycomb', 'Suggested') }}</span>
				</p>
				<p v-if="each.why !== ''" class="duplicate-copy__why" data-copy-why>
					{{ each.why }}
				</p>
				<dl class="duplicate-copy__facts">
					<template v-for="fact in facts(each.index)" :key="fact.label">
						<dt>{{ fact.label }}</dt>
						<dd>{{ fact.value }}</dd>
					</template>
				</dl>
				<div class="duplicate-copy__actions">
					<NcButton v-if="each.verdict === 'keep' && !each.onlyKept" @click="emit('toggle', each.index)">
						{{ t('honeycomb', 'Remove this copy') }}
					</NcButton>
					<NcButton v-else-if="each.verdict === 'undecided'" variant="primary" @click="emit('keepInstead', each.index)">
						{{ t('honeycomb', 'Keep this one') }}
					</NcButton>
					<template v-else-if="each.verdict === 'remove' || each.verdict === 'locked'">
						<NcButton variant="primary" @click="emit('keepInstead', each.index)">
							{{ t('honeycomb', 'Keep this one instead') }}
						</NcButton>
						<NcButton @click="emit('toggle', each.index)">
							{{ t('honeycomb', 'Keep this one too') }}
						</NcButton>
					</template>
				</div>
			</article>
		</div>
		<div class="duplicate-detail__actions">
			<p v-if="props.originalsProtected" class="duplicate-detail__line" data-duplicate-removing-off>
				{{ removingOffText() }}
			</p>
			<NcButton
				v-else-if="removedCount > 0"
				variant="primary"
				data-duplicate-remove
				:disabled="!props.removable"
				@click="emit('remove')">
				{{ removeLabel(removedCount) }}
			</NcButton>
			<BusyButton :busyLabel="t('honeycomb', 'Marking…')" :action="props.dismiss">
				{{ t('honeycomb', 'Not duplicates') }}
			</BusyButton>
			<NcButton @click="emit('keepAll')">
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

.duplicate-copy {
	display: grid;
	grid-template-columns: 96px minmax(0, 1fr);
	min-width: 0;
	gap: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	padding: calc(2 * var(--default-grid-baseline));
	border: 2px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.duplicate-copy > :not(.duplicate-copy__pic) {
	grid-column: 2;
	min-width: 0;
}

.duplicate-copy--keep {
	border-color: var(--color-success);
}

.duplicate-copy--remove {
	border-style: dashed;
}

.duplicate-copy--locked {
	border-color: var(--color-warning);
}

.duplicate-copy__pic {
	grid-row: 1 / span 5;
	width: 100%;
	aspect-ratio: 4 / 3;
	object-fit: contain;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.duplicate-copy__name {
	margin: 0;
	overflow-wrap: anywhere;
}

.duplicate-copy__verdict {
	display: flex;
	align-items: center;
	gap: var(--default-grid-baseline);
	margin: 0;
	font-weight: bold;
}

.duplicate-copy__chip {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-pill);
	font-weight: normal;
}

.duplicate-copy__facts {
	display: grid;
	grid-template-columns: auto 1fr;
	gap: 0 calc(2 * var(--default-grid-baseline));
	margin: 0;
}

.duplicate-copy__facts dt {
	color: var(--color-text-maxcontrast);
}

.duplicate-copy__facts dd {
	margin: 0;
	overflow-wrap: anywhere;
}

.duplicate-copy__why {
	margin: 0;
}

.duplicate-copy__actions,
.duplicate-detail__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
