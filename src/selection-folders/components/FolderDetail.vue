<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyVerdict } from '../copy-class.ts'
import type { ClassChip, FolderPreview } from '../preview-model.ts'
import type { FolderKind } from '../trip-tag.ts'

import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import AppIcon from '../../components/AppIcon.vue'
import ClassBar from './ClassBar.vue'
import FolderPlace from './FolderPlace.vue'
import PairCard from './PairCard.vue'
import { blockedTip, tip } from '../../shared/tooltip-flow.ts'
import { COPY_CLASSES } from '../copy-class.ts'
import { chipVerdicts } from '../preview-model.ts'
import { kindGroupText, kindText } from '../selection-folders-kind-text.ts'
import { backToListText, cancelText, chipText, editTagLockedText, editTagText, noClassText, noPhotosText, saveText, showAllText, tagText, tripFolderLine, tripLabelText, tripProblemText } from '../selection-folders-text.ts'
import { FOLDER_KINDS, tripNameProblem } from '../trip-tag.ts'

const props = defineProps<{
	preview: FolderPreview
	/** The folder's tags are written: its tag is fixed (SELFOLDERS-004.8). */
	tagFixed?: boolean
	/** The copies step 2 is moving now, dimmed (SELFOLDERS-005 *The run*). */
	moving?: ReadonlySet<number>
	/** The copy whose pair is being opened. */
	opening?: number | null
}>()

const emit = defineEmits<{
	/** Back to the folder list (phone). */
	back: []
	/** Opens one pair from its thumbnails (SELFOLDERS-003.6). */
	openPair: [verdict: CopyVerdict, from: HTMLElement]
	/** Sets the flags of one pair. */
	pairFlags: [copyId: number, flags: { excluded?: boolean, notACopy?: boolean }]
	/** Saves the folder's trip (SELFOLDERS-003.10). */
	trip: [trip: string]
	/** Switches the folder's kind (SELFOLDERS-003.13). */
	kind: [kind: FolderKind]
}>()

const chip = ref<ClassChip>('all')
const editing = ref(false)
const draft = ref('')
const problem = computed(() => tripNameProblem(draft.value))
const shown = computed(() => chipVerdicts(props.preview.verdicts, chip.value))
/** *All*, then every class with a copy in the folder. */
const chips = computed(() => [
	{ chip: 'all' as const, count: props.preview.verdicts.length },
	...COPY_CLASSES.filter((copyClass) => props.preview.counts[copyClass] > 0).map((copyClass) => ({ chip: copyClass, count: props.preview.counts[copyClass] })),
])

watch(() => props.preview.folder.folderId, () => {
	chip.value = 'all'
	editing.value = false
})

/**
 *
 */
function edit() {
	draft.value = props.preview.trip
	editing.value = true
}

/** Emits the other kind; the pressed one changes nothing. */
function switchKind(kind: FolderKind) {
	if (kind !== props.preview.folder.kind) {
		emit('kind', kind)
	}
}

/**
 *
 */
function save() {
	if (problem.value === null) {
		emit('trip', draft.value.trim())
		editing.value = false
	}
}
</script>

<template>
	<section class="folder-detail" :aria-label="props.preview.trip">
		<NcButton
			variant="tertiary"
			class="folder-detail__back"
			v-bind="tip(backToListText())"
			@click="emit('back')">
			<template #icon>
				<AppIcon name="back" />
			</template>
			{{ backToListText() }}
		</NcButton>
		<h3 class="folder-detail__title">
			{{ props.preview.trip }}
		</h3>
		<FolderPlace class="folder-detail__place" :path="props.preview.folder.path" />
		<ClassBar :counts="props.preview.counts" />
		<div class="folder-detail__kind" role="group" :aria-label="kindGroupText()">
			<span class="folder-detail__kind-label" aria-hidden="true">{{ kindGroupText() }}</span>
			<NcButton
				v-for="kind in FOLDER_KINDS"
				:key="kind"
				:pressed="props.preview.folder.kind === kind"
				v-bind="blockedTip(kindText(kind), props.tagFixed ? editTagLockedText() : null)"
				:data-kind="kind"
				@click="switchKind(kind)">
				{{ kindText(kind) }}
			</NcButton>
		</div>
		<form v-if="editing" class="folder-detail__edit" @submit.prevent="save">
			<NcTextField
				v-model="draft"
				:label="tripLabelText()"
				:error="problem !== null"
				:helperText="problem === null ? '' : tripProblemText(problem)" />
			<NcButton type="submit" variant="primary" v-bind="blockedTip(saveText(), problem === null ? null : tripProblemText(problem))">
				{{ saveText() }}
			</NcButton>
			<NcButton v-bind="tip(cancelText())" @click="editing = false">
				{{ cancelText() }}
			</NcButton>
		</form>
		<p v-else class="folder-detail__tag">
			<span data-tag>{{ tagText(props.preview.tag) }}</span>
			<NcButton
				variant="tertiary"
				v-bind="blockedTip(editTagText(), props.tagFixed ? editTagLockedText() : null)"
				@click="edit">
				{{ editTagText() }}
			</NcButton>
			<span v-if="props.tagFixed" class="folder-detail__fixed" data-tag-fixed>{{ editTagLockedText() }}</span>
		</p>
		<p v-if="props.preview.tripFolder !== null" class="folder-detail__trip-folder">
			{{ tripFolderLine(props.preview.tripFolder) }}
		</p>
		<NcEmptyContent v-if="props.preview.verdicts.length === 0" :name="noPhotosText()" />
		<template v-else>
			<div class="folder-detail__chips" role="group">
				<NcButton
					v-for="item in chips"
					:key="item.chip"
					:pressed="chip === item.chip"
					:data-chip="item.chip"
					v-bind="tip(chipText(item.chip, item.count))"
					@click="chip = item.chip">
					{{ chipText(item.chip, item.count) }}
				</NcButton>
			</div>
			<NcEmptyContent v-if="shown.length === 0 && chip !== 'all'" :name="noClassText(chip)">
				<template #action>
					<NcButton v-bind="tip(showAllText())" @click="chip = 'all'">
						{{ showAllText() }}
					</NcButton>
				</template>
			</NcEmptyContent>
			<div v-else class="folder-detail__pairs">
				<PairCard
					v-for="verdict in shown"
					:key="verdict.facts.fileId"
					:verdict="verdict"
					:class="{ 'folder-detail__pair--moving': props.moving?.has(verdict.facts.fileId) }"
					:aria-busy="props.moving?.has(verdict.facts.fileId) ? 'true' : undefined"
					:opening="props.opening === verdict.facts.fileId"
					@look="(from) => emit('openPair', verdict, from)"
					@flags="(flags) => emit('pairFlags', verdict.facts.fileId, flags)" />
			</div>
		</template>
	</section>
</template>

<style scoped>
.folder-detail__pair--moving {
	opacity: 0.5;
}

.folder-detail {
	display: grid;
	gap: 8px;
	min-width: 0;
}

.folder-detail__title {
	margin: 0;
	overflow-wrap: anywhere;
}

.folder-detail__kind,
.folder-detail__tag,
.folder-detail__edit,
.folder-detail__chips {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin: 0;
}

.folder-detail__kind-label,
.folder-detail__fixed {
	color: var(--color-text-maxcontrast);
}

.folder-detail__trip-folder {
	margin: 0;
	color: var(--color-text-maxcontrast);
}

.folder-detail__pairs {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
	gap: 8px;
}

@media (min-width: 900px) {
	.folder-detail__back {
		display: none;
	}

	.folder-detail__pairs {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}

@media (min-width: 1280px) {
	.folder-detail__pairs {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
}
</style>
