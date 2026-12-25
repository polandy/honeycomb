<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Flag } from '../logic/decision.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LookalikeCopies, ScopeChoice, ScopePart, SimilarPhoto } from '../logic/lookalike-group.ts'
import type { LookalikeAnswer } from '../logic/lookalikes.ts'
import type { Picture } from '../logic/pairing.ts'
import type { LookalikeState } from '../loupe/loupe-lookalikes.ts'
import type { LookalikeRemovalView } from '../loupe/use-lookalike-cleanup.ts'
import type { ComparePhase } from '../loupe/use-lookalike-compare.ts'
import type { FlagsPhase } from '../loupe/use-lookalike-flags.ts'

import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import LookalikeCompareNote from './LookalikeCompareNote.vue'
import LookalikeCopiesSection from './LookalikeCopiesSection.vue'
import LookalikeSimilarCard from './LookalikeSimilarCard.vue'
import ModalPanel from './ModalPanel.vue'
import { FLAG_ICONS } from '../cull/flag-icons.ts'
import { useCachedThumbs, useThumbEdits } from '../edit/thumb-edits.ts'
import { intentFlag } from '../logic/decision-change.ts'
import { FLAG } from '../logic/decision.ts'
import { GROUP_PAGE, inScope, moreCount, otherCopies, readLookalikeGroup, SCOPE_PARTS, SIMILAR_BITS } from '../logic/lookalike-group.ts'
import { scopeChipText, similarLine, similarMarks } from '../loupe/lookalike-group-text.ts'
import { LOOKALIKE_PHASE } from '../loupe/loupe-lookalikes.ts'
import { COMPARE_PHASE } from '../loupe/use-lookalike-compare.ts'
import { FLAGS_PHASE } from '../loupe/use-lookalike-flags.ts'
import { keyCap, useCloseKey, useDialogHotkeys } from '../shared/hotkeys-flow.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { ROVING_ITEM, useRovingFocus } from '../shared/roving-focus.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The loupe's look-up of the shown photo (LOUPE-005). */
	state: LookalikeState<LookalikeAnswer>
	/** The shown photo: its card comes first among the similar ones. */
	photo: { readonly fileId: number, readonly name: string, readonly folder: string, readonly preview: string, readonly picture?: Picture<SourceEntry> }
	scope: ScopeChoice
	/** The preview of a file of the answer. */
	previewOf: (fileId: number, etag: string) => string
	/** The similar photos' flags: whether they are read, and each one's (LOUPE-005.18). */
	flags: { readonly phase: FlagsPhase, readonly flagOf: (fileId: number) => Flag }
	/** Moving the copies to the trash bin (LOUPE-005.19); null shows the copy rows only. */
	removal?: LookalikeRemovalView | null
	/** Where *Compare them* stands (LOUPE-005.26). */
	comparing?: ComparePhase
}>(), { removal: null, comparing: COMPARE_PHASE.IDLE })

const emit = defineEmits<{
	/** Back to the photo. */
	backToPhoto: []
	/** Ask again after a failed look-up. */
	retry: []
	/** The scope chips switched. */
	chooseScope: [choice: ScopeChoice]
	/** Sets a similar photo's flag (LOUPE-005.13). */
	setFlag: [photo: SimilarPhoto, flag: Flag]
	/** Picks the focused photo, none for the shown photo's card, and rejects the other cards shown (LOUPE-005.14). */
	pickThisRejectRest: [focused: SimilarPhoto | null, others: SimilarPhoto[]]
	/** Takes back the latest flag step (LOUPE-005.15). */
	undoFlagStep: []
	/** Asks to move the copies marked *Remove* to the trash bin (LOUPE-005.19). */
	askRemove: [copies: LookalikeCopies]
	cancelRemove: []
	confirmRemove: []
	/** Queues the server hash run of the folders whose photos are not compared yet (LOUPE-005.26). */
	compare: [folders: readonly string[]]
	/** Hands a locked copy's folder to *Selection folders* (LOUPE-005.25). */
	openSelectionFolder: [folder: { folderId: number, path: string }]
}>()

/** The key that opens and closes the group, as the loupe's key map has it. */
const TOGGLE_KEY = 's'
const ROVING = { [ROVING_ITEM]: '' }
const NO_MARKS: readonly string[] = []

const checking = computed(() => props.state.phase === LOOKALIKE_PHASE.WAITING || props.state.phase === LOOKALIKE_PHASE.CHECKING)
const group = computed(() => (props.state.phase === LOOKALIKE_PHASE.READY ? readLookalikeGroup(props.state.answer) : null))
const others = computed(() => otherCopies(group.value?.copies ?? null))
const inChosen = computed(() => inScope(group.value?.similar ?? [], props.scope))
const noPart = computed(() => SCOPE_PARTS.every((part) => !props.scope[part]))
const shownCount = ref(GROUP_PAGE)
const more = computed(() => moreCount(inChosen.value.length, shownCount.value))
const cardFocus = useRovingFocus()

/** The similar photos shown, of the chosen scope and the pages shown. */
const shownSimilar = computed(() => inChosen.value.slice(0, shownCount.value))
const thumbOf = useThumbEdits()
const similarThumbOf = useCachedThumbs(() => shownSimilar.value.map(({ fileId, etag, folder, sidecarIds }) => ({ fileId, etag, folder, sidecarIds: sidecarIds ?? [] })))
/** The cards: the shown photo, then the similar photos shown; a card with a photo of a free folder carries its flag. */
const cards = computed(() => [
	{ fileId: props.photo.fileId, photo: null, flag: null, name: props.photo.name, folder: props.photo.folder, line: t('honeycomb', 'This photo'), marks: NO_MARKS, preview: props.photo.preview, thumb: props.photo.picture === undefined ? null : thumbOf(props.photo.picture) },
	...shownSimilar.value.map((photo) => ({
		fileId: photo.fileId,
		photo,
		flag: photo.locked ? null : props.flags.flagOf(photo.fileId),
		name: photo.name,
		folder: photo.folder,
		line: similarLine(photo),
		marks: similarMarks(photo),
		preview: props.previewOf(photo.fileId, photo.etag),
		thumb: similarThumbOf(photo.fileId),
	})),
])
const flagsReady = computed(() => props.flags.phase === FLAGS_PHASE.READY)
/** The focused card's photo, null for the shown photo's card. */
const focused = computed(() => cards.value[cardFocus.active.value]?.photo ?? null)
/** The cards *Pick this, reject the rest* would reject: the others shown, free and not rejected yet. */
const restCount = computed(() => shownSimilar.value.filter((photo) => photo !== focused.value && !photo.locked && props.flags.flagOf(photo.fileId) !== FLAG.REJECTED).length)
/** The bar button's words: *Reject the other n* from the shown photo's card, else *Pick this, reject the other n*. */
const restText = computed(() => {
	const count = formatNumber(restCount.value)
	return focused.value === null ? t('honeycomb', 'Reject the other {count}', { count }, undefined, PLAIN_TEXT) : t('honeycomb', 'Pick this, reject the other {count}', { count }, undefined, PLAIN_TEXT)
})

/** Picks the focused card and rejects the other cards shown. */
function pickRest() {
	emit('pickThisRejectRest', focused.value, shownSimilar.value.filter((photo) => photo !== focused.value))
}

/** Whether the flags may change now: read, and the focus is no locked card. */
const flaggable = computed(() => flagsReady.value && focused.value?.locked !== true)
/** Why *Pick this, reject the rest* would change nothing now; null when it would (design concept §5.5). */
const restBlocked = computed(() => {
	if (!flagsReady.value) {
		return t('honeycomb', 'Still loading')
	}
	if (!flaggable.value) {
		return t('honeycomb', 'This photo is locked')
	}
	return restCount.value === 0 ? t('honeycomb', 'No other photo to reject') : null
})

/** Switches one scope part. */
function toggle(part: ScopePart) {
	emit('chooseScope', { ...props.scope, [part]: !props.scope[part] })
}

watch(() => props.scope, () => {
	shownCount.value = GROUP_PAGE
	cardFocus.reset()
})

/** `S` goes back to the photo, as it opened the group. */
useCloseKey(TOGGLE_KEY, () => emit('backToPhoto'))
/** The flag keys act on the focused card, `Shift+P` on the rest, `Ctrl+Z` takes back (LOUPE-005.13–.15). */
useDialogHotkeys(() => ({
	undo: () => void emit('undoFlagStep'),
	'pick-rest': () => (restBlocked.value === null ? void pickRest() : false),
	decide: (intent) => {
		const flag = intentFlag(intent)
		const photo = focused.value
		return flag !== null && photo !== null && flaggable.value ? void emit('setFlag', photo, flag) : false
	},
}))
</script>

<template>
	<ModalPanel
		:title="t('honeycomb', 'Copies and similar · {name}', { name: props.photo.name }, undefined, PLAIN_TEXT)"
		size="full"
		container=".photo-loupe"
		@close="emit('backToPhoto')">
		<div class="lookalike-group">
			<div class="lookalike-group__head">
				<NcButton variant="tertiary" v-bind="tip(t('honeycomb', 'Back to the photo'), keyCap('lookalikes'))" @click="emit('backToPhoto')">
					<template #icon>
						<AppIcon name="back" />
					</template>
					{{ t('honeycomb', 'Back to the photo') }}
				</NcButton>
			</div>
			<p
				v-if="checking"
				class="lookalike-group__checking"
				role="progressbar"
				:aria-label="t('honeycomb', 'Checking for copies and similar photos')">
				{{ t('honeycomb', 'Checking…') }}
			</p>
			<div v-else-if="group === null" class="lookalike-group__failed">
				<p>{{ t('honeycomb', 'The check failed.') }}</p>
				<NcButton v-if="props.state.phase === LOOKALIKE_PHASE.FAILED" v-bind="tip(t('honeycomb', 'Try again'))" @click="emit('retry')">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
			</div>
			<template v-else>
				<div class="lookalike-group__scope" role="group" :aria-label="t('honeycomb', 'Search scope for similar photos')">
					<NcButton
						v-for="part in SCOPE_PARTS"
						:key="part"
						variant="secondary"
						:data-scope-part="part"
						:pressed="props.scope[part]"
						v-bind="tip(scopeChipText(part, group.scope[part]))"
						@update:pressed="toggle(part)">
						{{ scopeChipText(part, group.scope[part]) }}
					</NcButton>
				</div>
				<p v-if="group.unreadable > 0" class="lookalike-group__note">
					{{ n('honeycomb', '{count} folder could not be read. The rest is shown.', '{count} folders could not be read. The rest is shown.', group.unreadable, { count: formatNumber(group.unreadable) }, PLAIN_TEXT) }}
				</p>
				<LookalikeCompareNote
					v-if="group.notCompared > 0"
					:count="group.notCompared"
					:canCompare="group.unhashedFolders.length > 0"
					:phase="props.comparing"
					@compare="emit('compare', group.unhashedFolders)" />
				<p v-if="others === 0 && group.similar.length === 0">
					{{ t('honeycomb', 'No copies or similar photos found.') }}
				</p>
				<LookalikeCopiesSection
					v-if="others > 0 && group.copies !== null"
					:copies="group.copies"
					:lead="group.lead"
					:previewOf="props.previewOf"
					:removal="props.removal"
					container=".photo-loupe"
					@askRemove="emit('askRemove', $event)"
					@cancelRemove="emit('cancelRemove')"
					@confirmRemove="emit('confirmRemove')"
					@openSelectionFolder="emit('openSelectionFolder', $event)" />
				<section v-if="group.similar.length > 0" class="lookalike-group__section" data-lookalike-similar>
					<h3>{{ t('honeycomb', 'Similar ({count})', { count: formatNumber(inChosen.length) }, undefined, PLAIN_TEXT) }}</h3>
					<p class="lookalike-group__note">
						{{ t('honeycomb', 'Looks alike, at most {most} of {of} bits, in the chosen folders. Copies are left out. Closest first.', { most: formatNumber(SIMILAR_BITS.MOST), of: formatNumber(SIMILAR_BITS.OF) }, undefined, PLAIN_TEXT) }}
					</p>
					<p v-if="noPart">
						{{ t('honeycomb', 'Switch on a folder above to see similar photos.') }}
					</p>
					<p v-else-if="props.flags.phase === FLAGS_PHASE.FAILED" class="lookalike-group__note">
						{{ t('honeycomb', 'The flags could not be read.') }}
					</p>
					<ul
						v-if="!noPart"
						class="lookalike-group__cards"
						:aria-label="t('honeycomb', 'Similar photos')"
						@keydown="cardFocus.onKeydown"
						@focusin="cardFocus.onFocusin">
						<LookalikeSimilarCard
							v-for="(card, index) in cards"
							:key="card.fileId"
							v-bind="ROVING"
							:data-similar-card="card.fileId"
							:tabindex="cardFocus.tabindex(index)"
							:name="card.name"
							:folder="card.folder"
							:line="card.line"
							:marks="card.marks"
							:preview="card.preview"
							:thumb="card.thumb"
							:flag="card.flag"
							:disabled="!flagsReady"
							:buttonTabindex="cardFocus.tabindex(index)"
							@flag="card.photo !== null && emit('setFlag', card.photo, $event)" />
					</ul>
					<div v-if="!noPart" class="lookalike-group__more lookalike-group__rest">
						<NcButton variant="primary" v-bind="blockedTip(restText, restBlocked, keyCap('pick-rest'), true)" @click="pickRest">
							<template #icon>
								<AppIcon :name="FLAG_ICONS.picked" />
							</template>
							{{ restText }}
						</NcButton>
					</div>
					<div v-if="!noPart && more > 0" class="lookalike-group__more">
						<p class="lookalike-group__note">
							{{ t('honeycomb', 'Narrow the scope above to see fewer.') }}
						</p>
						<NcButton v-bind="tip(t('honeycomb', 'Show {count} more', { count: formatNumber(more) }, undefined, PLAIN_TEXT))" @click="shownCount += GROUP_PAGE">
							{{ t('honeycomb', 'Show {count} more', { count: formatNumber(more) }, undefined, PLAIN_TEXT) }}
						</NcButton>
					</div>
				</section>
			</template>
		</div>
	</ModalPanel>
</template>

<style scoped>
.lookalike-group {
	display: flex;
	flex-direction: column;
	gap: calc(3 * var(--default-grid-baseline));
	min-width: 0;
	padding-bottom: calc(4 * var(--default-grid-baseline));
	overflow-wrap: anywhere;
}

.lookalike-group p,
.lookalike-group h3 {
	margin: 0;
}

.lookalike-group__scope,
.lookalike-group__more {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
}

.lookalike-group__note {
	color: var(--color-text-maxcontrast);
}

.lookalike-group__section {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
	min-width: 0;
}

.lookalike-group__cards {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr));
	gap: calc(2 * var(--default-grid-baseline));
	margin: 0;
	padding: 0;
}

/* Every target is 44 px under a coarse pointer (design concept §5). */
@media (pointer: coarse) {
	.lookalike-group :deep(button) {
		min-height: 44px;
	}
}
</style>
