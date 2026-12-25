<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { PictureFile } from '../logic/delete-summary.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { NamedPicture } from '../logic/move-candidates.ts'
import type { ConflictChoice, PlannedPicture } from '../logic/move-plan.ts'

import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import ConflictChoiceGroup from './ConflictChoiceGroup.vue'
import SmallPicture from './SmallPicture.vue'
import { useThumbEdits } from '../edit/thumb-edits.ts'
import { folderLabel } from '../logic/cull.ts'
import { imageMember, smallSource } from '../logic/image-tiers.ts'
import { addedSuffix } from '../logic/move-candidates.ts'
import { folderName } from '../logic/move-targets.ts'
import { badgeExtension } from '../logic/pair-badge.ts'
import { leavesStorageText, numberFallbackText } from '../move/move-text.ts'
import { formatFileSize, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	named: NamedPicture
	/** The picture's plan, null when it would leave its storage. */
	planned: PlannedPicture | null
	folderSet: FolderSet
	imageUrl: ImageUrlFor
}>()

const emit = defineEmits<{
	/** How the picture's conflict is settled. */
	choose: [choice: ConflictChoice]
}>()

/** Points from the old name to the new one. */
const ARROW = '→'

const thumbOf = useThumbEdits()
const open = ref(false)
const picture = computed(() => props.named.picture)
const files = computed(() => props.named.candidate.files)
const details = computed(() => [...files.value.map(({ entry }) => badgeExtension(entry)), formatFileSize(files.value.reduce((sum, { entry }) => sum + entry.size, 0))].join(' · '))
const replaces = computed(() => props.planned?.files.some((file) => file.replace !== null) ?? false)
const suffix = computed(() => (props.planned === null ? null : addedSuffix(props.named.candidate.rendered[0]!, props.planned.files[0]!.path)))
const skipped = computed(() => props.planned !== null && !props.planned.sent)
const choice = computed<ConflictChoice>(() => (skipped.value ? 'skip' : replaces.value ? 'replace' : 'suffix'))
const clashFolder = computed(() => {
	const path = props.planned?.files[0]?.path ?? ''
	return folderName(path.slice(0, path.lastIndexOf('/')))
})

/** The status tags after the new name: skipped, what replaces, the suffix added or ready, then `{number}` from the sequence (MOVE-004.6). */
const tags = computed(() => {
	const planned = props.planned!
	const added = suffix.value === null
		? []
		: [{ text: planned.inConflict ? t('honeycomb', 'Suffix {suffix} added', { suffix: suffix.value }, undefined, PLAIN_TEXT) : t('honeycomb', '{suffix}: same name as another photo', { suffix: suffix.value }, undefined, PLAIN_TEXT), warn: false }]
	const status = [
		...(skipped.value ? [{ text: t('honeycomb', 'Skipped'), warn: false }] : []),
		...(!skipped.value && replaces.value ? [{ text: t('honeycomb', 'Replaces existing file'), warn: true }] : []),
		...(skipped.value || replaces.value ? [] : added),
	]
	return [
		...(status.length > 0 || props.named.numberFallback ? status : [{ text: t('honeycomb', 'Ready'), warn: false }]),
		...(props.named.numberFallback ? [{ text: numberFallbackText(), warn: false }] : []),
	]
})

/** The file's current path as the grid names its folder. */
const pathOf = ({ entry }: PictureFile) => `${folderLabel(picture.value.folder, props.folderSet)}/${entry.path.slice(entry.path.lastIndexOf('/') + 1)}`
const paths = computed(() => (props.planned?.files ?? files.value.map((file) => ({ file, path: null }))).map(({ file, path }) => ({ id: file.entry.fileId, from: pathOf(file), to: path })))
</script>

<template>
	<li
		class="new-name"
		:class="{ 'new-name--conflict': props.planned?.inConflict, 'new-name--skipped': skipped, 'new-name--not-moved': props.planned === null }">
		<div v-if="props.planned?.inConflict" class="new-name__bar">
			<span class="new-name__clash">{{ t('honeycomb', 'a file with this name is already in {folder}', { folder: clashFolder }, undefined, PLAIN_TEXT) }}</span>
			<ConflictChoiceGroup :choice="choice" :label="t('honeycomb', 'On conflict')" @choose="emit('choose', $event)" />
		</div>
		<div class="new-name__row">
			<SmallPicture
				class="new-name__thumb"
				loading="lazy"
				:src="smallSource(imageMember(picture), props.imageUrl)"
				:thumb="thumbOf(picture)" />
			<template v-if="props.planned === null">
				<span class="new-name__from">
					<span class="new-name__reason"><span class="new-name__old" translate="no">{{ picture.baseName }}</span> {{ leavesStorageText() }}</span>
					<span class="new-name__files">{{ details }}</span>
				</span>
			</template>
			<template v-else>
				<span class="new-name__from">
					<span class="new-name__old" translate="no">{{ picture.baseName }}</span>
					<span class="new-name__files">{{ details }}</span>
				</span>
				<span class="new-name__arrow" aria-hidden="true">{{ ARROW }}</span>
				<span class="new-name__to">
					<code class="new-name__new" translate="no"><span
						v-for="(segment, index) in props.named.name"
						:key="index"
						:class="{ 'new-name__job': segment.job }">{{ segment.text }}</span><span v-if="suffix !== null" class="new-name__suffix">{{ suffix }}</span></code>
					<span
						v-for="tag in tags"
						:key="tag.text"
						class="new-name__tag"
						:class="{ 'new-name__tag--warn': tag.warn }">{{ tag.text }}</span>
				</span>
			</template>
			<button
				type="button"
				class="new-name__toggle"
				:aria-expanded="open"
				:aria-label="t('honeycomb', 'Files of {name}', { name: picture.baseName }, undefined, PLAIN_TEXT)"
				v-bind="tip(t('honeycomb', 'Files of {name}', { name: picture.baseName }, undefined, PLAIN_TEXT))"
				@click="open = !open">
				<AppIcon name="chevronRight" />
			</button>
		</div>
		<ul v-if="open" class="new-name__paths">
			<li
				v-for="path in paths"
				:key="path.id"
				class="new-name__file"
				translate="no">
				<span>{{ path.from }}</span>
				<span v-if="path.to !== null">{{ ARROW }} {{ path.to }}</span>
			</li>
		</ul>
	</li>
</template>

<style scoped src="./new-name-row.css" />
