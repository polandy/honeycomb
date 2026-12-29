<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyVerdict, MemberFacts } from '../copy-class.ts'

import { computed } from 'vue'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import SmallPicture from '../../components/SmallPicture.vue'
import { useCachedThumbs } from '../../edit/thumb-edits.ts'
import { tip } from '../../shared/tooltip-flow.ts'
import { thumbnailUrl, thumbPhoto } from '../copy-picture.ts'
import { className, excludedText, excludeText, includeText, moreText, noneText, notACopyText, pairNamesText, pairNote, undoNotACopyText } from '../selection-folders-text.ts'
import { compareText, openCopyText } from '../selection-folders-viewer-text.ts'

const props = defineProps<{
	verdict: CopyVerdict
	/** The pair's files are being read (SELFOLDERS-003.16). */
	opening?: boolean
}>()

const emit = defineEmits<{
	/** Opens the pair in the compare, or its copy in the loupe, from the pressed thumbnails (SELFOLDERS-003.6). */
	look: [from: HTMLElement]
	/** Sets *Exclude* or *Not a copy* of the pair (SELFOLDERS-003.7, 003.8). */
	flags: [flags: { excluded?: boolean, notACopy?: boolean }]
}>()

const ARROW = '→'

/** The copy's photo the pair shows: its rendered member, else its first. */
const copy = computed(() => props.verdict.facts.members.find((member) => !member.raw) ?? props.verdict.facts.members[0]!)
const original = computed(() => props.verdict.original)
/** Marked not a copy, the pair still names the original it was matched to. */
const matched = computed(() => props.verdict.facts.notACopy && props.verdict.facts.originals.length > 0)

const thumbOf = useCachedThumbs(() => {
	const matching = props.verdict.facts.originals.find(({ members }) => members.some((member) => member.fileId === original.value?.fileId))
	return [thumbPhoto(copy.value, props.verdict.facts.sidecars), ...(original.value === null ? [] : [thumbPhoto(original.value, matching?.sidecars)])]
})
const nameOf = ({ path }: MemberFacts) => path.slice(path.lastIndexOf('/') + 1)
/** Asks to open the pair, once until its files are read. */
function press({ currentTarget }: MouseEvent) {
	if (!props.opening && currentTarget instanceof HTMLElement) {
		emit('look', currentTarget)
	}
}
/** What pressing the thumbnails opens: the compare, or the copy alone. */
const openLabel = computed(() => (original.value === null || matched.value ? openCopyText(nameOf(copy.value)) : compareText(nameOf(copy.value), nameOf(original.value))))
</script>

<template>
	<article
		class="pair-card"
		:class="{ 'pair-card--excluded': props.verdict.facts.excluded }"
		:data-copy="props.verdict.facts.fileId"
		:data-class="props.verdict.copyClass">
		<NcButton
			variant="tertiary"
			wide
			class="pair-card__open"
			:aria-label="openLabel"
			v-bind="tip(openLabel)"
			:aria-busy="props.opening ? 'true' : undefined"
			@click="press">
			<span class="pair-card__photos">
				<NcLoadingIcon v-if="props.opening" class="pair-card__busy" />
				<SmallPicture
					class="pair-card__thumb"
					loading="lazy"
					:src="thumbnailUrl(copy)"
					:thumb="thumbOf(copy.fileId)" />
				<span class="pair-card__arrow" aria-hidden="true">{{ ARROW }}</span>
				<SmallPicture
					v-if="original !== null && !matched"
					class="pair-card__thumb"
					loading="lazy"
					:src="thumbnailUrl(original)"
					:thumb="thumbOf(original.fileId)" />
				<span v-else class="pair-card__none">{{ noneText() }}</span>
			</span>
		</NcButton>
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

/* The thumbnails fill the button, so nothing of its text layout applies. */
.pair-card__open :deep(.button-vue__wrapper),
.pair-card__open :deep(.button-vue__text) {
	display: block;
	width: 100%;
	margin: 0;
	padding: 0;
}

.pair-card__open.button-vue {
	padding: 2px;
}

.pair-card__photos {
	position: relative;
}

.pair-card__open[aria-busy='true'] .pair-card__arrow {
	visibility: hidden;
}

/* Over the thumbnails, so the card keeps its height. */
.pair-card__busy {
	position: absolute;
	inset: 0;
	margin: auto;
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
