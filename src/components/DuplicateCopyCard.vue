<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Verdict } from '../logic/duplicates-choice.ts'
import type { DuplicateCopy, DuplicateFile } from '../logic/duplicates.ts'
import type { FolderKind } from '../logic/folder-pairs.ts'

import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import PathText from './PathText.vue'
import SmallPicture from './SmallPicture.vue'
import { copyRowName, pixelsText, verdictText } from '../duplicates/duplicates-text.ts'
import { kindText } from '../duplicates/folder-pairs-text.ts'
import { copyPhoto, useCachedThumbs } from '../edit/thumb-edits.ts'
import { copyBytes } from '../logic/duplicates-choice.ts'
import { leadFile } from '../logic/duplicates.ts'
import { formatFileSize, t } from '../shared/l10n.ts'

const props = defineProps<{
	copy: DuplicateCopy
	/** The copy's place in its group, from 0, and the group's number of copies. */
	index: number
	total: number
	verdict: Verdict
	/** Whether it is the suggested keeper. */
	suggested: boolean
	/** Why it is the suggested keeper; empty for any other copy. */
	why: string
	previewUrl: (file: DuplicateFile) => string
	/** Its folder's kind, in words beside the path; none where the group does not know it. */
	kind?: FolderKind | undefined
	/** A mark beside the verdict, e.g. *This photo* in the loupe's group. */
	mark?: string | undefined
}>()

/** Between the file names of a copy. */
const FILES_JOINER = ' + '
/** The words of a copy's flag; any other is *no flag*. */
const FLAG_WORDS: Readonly<Record<string, () => string>> = { picked: () => t('honeycomb', 'Picked'), rejected: () => t('honeycomb', 'Rejected') }
const VERDICT_ICONS = { keep: 'check', remove: 'close', undecided: 'info', locked: 'lock', version: 'lock', unreadable: 'lock', notPermitted: 'lock', noTrashBin: 'lock', tooLarge: 'lock' } as const
const lead = computed(() => leadFile(props.copy))
const thumbOf = useCachedThumbs(() => [copyPhoto(props.copy)].filter((photo) => photo !== null))
const path = computed(() => {
	const name = lead.value?.name ?? ''
	return props.copy.folder === '' ? name : `${props.copy.folder}/${name}`
})

/** The pixels, size, files, rating, flag and tags of the copy, as label and value pairs. */
const facts = computed(() => {
	const copy = props.copy
	return [
		{ label: t('honeycomb', 'Pixels'), value: pixelsText(copy.width, copy.height) },
		{ label: t('honeycomb', 'Size'), value: formatFileSize(copyBytes(copy)) },
		{ label: t('honeycomb', 'Files'), value: copy.files.map((file) => file.name).join(FILES_JOINER) },
		{ label: t('honeycomb', 'Rating'), value: copy.rating ? '★'.repeat(copy.rating) : t('honeycomb', 'none') },
		{ label: t('honeycomb', 'Flag'), value: FLAG_WORDS[copy.flag ?? '']?.() ?? t('honeycomb', 'no flag') },
		{ label: t('honeycomb', 'Tags'), value: copy.tags.length > 0 ? copy.tags.join(', ') : t('honeycomb', 'none') },
	]
})
</script>

<template>
	<article
		class="duplicate-copy"
		:class="`duplicate-copy--${props.verdict}`"
		:data-duplicate-copy="props.index"
		:data-verdict="props.verdict"
		:aria-label="copyRowName(props.index + 1, props.total, path, verdictText(props.verdict))">
		<SmallPicture
			v-if="lead !== null"
			class="duplicate-copy__pic"
			loading="lazy"
			:src="props.previewUrl(lead)"
			:thumb="thumbOf(lead.fileId)"
			contain />
		<h3 class="duplicate-copy__name">
			<PathText :path="path" />
		</h3>
		<p class="duplicate-copy__verdict">
			<AppIcon :name="VERDICT_ICONS[props.verdict]" />
			{{ verdictText(props.verdict) }}
			<span v-if="props.suggested" class="duplicate-copy__chip">{{ t('honeycomb', 'Suggested') }}</span>
			<span v-if="props.kind !== undefined" class="duplicate-copy__chip" data-copy-kind>{{ kindText(props.kind) }}</span>
			<span v-if="props.mark !== undefined" class="duplicate-copy__chip" data-copy-mark>{{ props.mark }}</span>
		</p>
		<p v-if="props.why !== ''" class="duplicate-copy__why" data-copy-why>
			{{ props.why }}
		</p>
		<dl class="duplicate-copy__facts">
			<template v-for="fact in facts" :key="fact.label">
				<dt>{{ fact.label }}</dt>
				<dd>{{ fact.value }}</dd>
			</template>
		</dl>
		<div v-if="$slots.default" class="duplicate-copy__actions">
			<slot />
		</div>
	</article>
</template>

<style scoped>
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

.duplicate-copy--locked,
.duplicate-copy--version,
.duplicate-copy--unreadable,
.duplicate-copy--notPermitted,
.duplicate-copy--noTrashBin,
.duplicate-copy--tooLarge {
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
	flex-wrap: wrap;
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

.duplicate-copy__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline);
}
</style>
