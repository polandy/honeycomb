<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyVerdict, MemberFacts } from '../copy-class.ts'

import { generateUrl } from '@nextcloud/router'
import { computed } from 'vue'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import SmallPicture from '../../components/SmallPicture.vue'
import { imageUrl } from '../../api/listing.ts'
import { useCachedThumbs } from '../../edit/thumb-edits.ts'
import { etagVersion } from '../../logic/duplicates.ts'
import { PLAIN_TEXT, t } from '../../shared/l10n.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { className, excludedText, excludeText, includeText, moreText, noneText, notACopyText, pairNamesText, pairNote, undoNotACopyText } from '../selection-folders-text.ts'

const props = defineProps<{
	verdict: CopyVerdict
}>()

const emit = defineEmits<{
	/** Sets *Exclude* or *Not a copy* of the pair (SELFOLDERS-003.7, 003.8). */
	flags: [flags: { excluded?: boolean, notACopy?: boolean }]
}>()

const THUMBNAIL_SIZE = 256
const ARROW = '→'

/** The copy's photo the pair shows: its rendered member, else its first. */
const copy = computed(() => props.verdict.facts.members.find((member) => !member.raw) ?? props.verdict.facts.members[0]!)
const original = computed(() => props.verdict.original)
/** Marked not a copy, the pair still names the original it was matched to. */
const matched = computed(() => props.verdict.facts.notACopy && props.verdict.facts.originals.length > 0)

/** The photo of a member with the sidecars of its picture. */
const photoOf = (member: MemberFacts, sidecars: readonly { readonly fileId: number }[] = []) => ({ fileId: member.fileId, etag: member.etag, folder: member.path.slice(0, Math.max(0, member.path.lastIndexOf('/'))), sidecarIds: sidecars.map(({ fileId }) => fileId) })
const thumbOf = useCachedThumbs(() => {
	const matching = props.verdict.facts.originals.find(({ members }) => members.some((member) => member.fileId === original.value?.fileId))
	return [photoOf(copy.value, props.verdict.facts.sidecars), ...(original.value === null ? [] : [photoOf(original.value, matching?.sidecars)])]
})
const thumbnail = (member: MemberFacts) => imageUrl(member.fileId, THUMBNAIL_SIZE, etagVersion(member.etag ?? ''))
/** What a photo's link does: open the file in a new tab. */
const openText = ({ path }: MemberFacts) => t('honeycomb', 'Open {name} in Files', { name: path.slice(path.lastIndexOf('/') + 1) }, undefined, PLAIN_TEXT)
const fileUrl = (member: MemberFacts) => generateUrl('/f/{id}', { id: member.fileId })
</script>

<template>
	<article
		class="pair-card"
		:class="{ 'pair-card--excluded': props.verdict.facts.excluded }"
		:data-copy="props.verdict.facts.fileId"
		:data-class="props.verdict.copyClass">
		<div class="pair-card__photos">
			<a
				:href="fileUrl(copy)"
				target="_blank"
				rel="noopener"
				v-bind="tip(openText(copy))">
				<SmallPicture
					class="pair-card__thumb"
					loading="lazy"
					:src="thumbnail(copy)"
					:thumb="thumbOf(copy.fileId)" />
			</a>
			<span class="pair-card__arrow" aria-hidden="true">{{ ARROW }}</span>
			<a
				v-if="original !== null && !matched"
				:href="fileUrl(original)"
				target="_blank"
				rel="noopener"
				v-bind="tip(openText(original))">
				<SmallPicture
					class="pair-card__thumb"
					loading="lazy"
					:src="thumbnail(original)"
					:thumb="thumbOf(original.fileId)" />
			</a>
			<span v-else class="pair-card__none">{{ noneText() }}</span>
		</div>
		<div class="pair-card__facts">
			<span :class="`pair-card__chip pair-card__chip--${props.verdict.copyClass}`">{{ className(props.verdict.copyClass) }}</span>
			<NcActions
				:aria-label="moreText()"
				forceMenu
				class="pair-card__more"
				v-bind="tip(moreText())">
				<NcActionButton v-if="props.verdict.facts.excluded" v-bind="tip(includeText())" @click="emit('flags', { excluded: false })">
					{{ includeText() }}
				</NcActionButton>
				<NcActionButton v-else v-bind="tip(excludeText())" @click="emit('flags', { excluded: true })">
					{{ excludeText() }}
				</NcActionButton>
				<NcActionButton v-if="props.verdict.facts.notACopy" v-bind="tip(undoNotACopyText())" @click="emit('flags', { notACopy: false })">
					{{ undoNotACopyText() }}
				</NcActionButton>
				<NcActionButton v-else-if="props.verdict.original !== null" v-bind="tip(notACopyText())" @click="emit('flags', { notACopy: true })">
					{{ notACopyText() }}
				</NcActionButton>
			</NcActions>
		</div>
		<p class="pair-card__names">
			{{ pairNamesText(copy.path, matched || original === null ? null : original.path) }}
		</p>
		<p class="pair-card__note">
			{{ pairNote(props.verdict) }}<template v-if="props.verdict.facts.excluded">
				· {{ excludedText() }}
			</template>
		</p>
	</article>
</template>

<style scoped>
.pair-card {
	display: grid;
	gap: 4px;
	min-width: 0;
	padding: 6px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 8px);
	background: var(--color-main-background);
}

.pair-card--excluded {
	opacity: .55;
}

.pair-card__photos {
	display: grid;
	grid-template-columns: 1fr 22px 1fr;
	align-items: center;
	gap: 4px;
}

.pair-card__thumb,
.pair-card__none {
	display: grid;
	place-items: center;
	width: 100%;
	aspect-ratio: 3 / 2;
	object-fit: cover;
	border-radius: var(--border-radius, 6px);
	background: var(--color-background-dark);
	color: var(--color-text-maxcontrast);
}

.pair-card__arrow {
	text-align: center;
	color: var(--color-text-maxcontrast);
}

.pair-card__facts {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 4px;
}

.pair-card__chip {
	border-radius: var(--border-radius-pill, 999px);
	padding: 2px 9px;
	font-size: var(--font-size-small, 13px);
	font-weight: 600;
	background: var(--color-background-dark);
}

.pair-card__names,
.pair-card__note {
	margin: 0;
	overflow-wrap: anywhere;
	font-size: var(--font-size-small, 13px);
}

.pair-card__note {
	color: var(--color-text-maxcontrast);
}
</style>
