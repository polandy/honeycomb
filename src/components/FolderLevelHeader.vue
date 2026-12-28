<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderNode } from '../logic/folder-hierarchy.ts'

import { computed, h } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import AppIcon from './AppIcon.vue'
import FolderBreadcrumb from './FolderBreadcrumb.vue'
import PageTitleRow from './PageTitleRow.vue'
import { largeSubtreeText, progressTitle } from '../folders/folders-text.ts'
import { breadcrumb, isLargeSubtree, scopeSums } from '../logic/folder-hierarchy.ts'
import { upLevel } from '../logic/folder-level.ts'
import { t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

/** The sticky top of *Folders*: *Up*, the breadcrumb and the switch, then the title row with *Cull this folder* (FOLDERS-009). */
const props = defineProps<{
	tree: readonly FolderNode[]
	/** The shown level, null for the *Library*. */
	level: FolderNode | null
	/** The root of the progress card, null for the whole library. */
	root: string | null
	/** Whether the level is the one *Folders* opens on; it keeps the progress title. */
	atStart: boolean
	/** The listed folders and their size, or why they are not known. */
	meta: string
	includeSubfolders: boolean
	/** True until the folders are read. */
	loading: boolean
	/** True while a scroll down slides the header out of view (FOLDERS-009.31). */
	hidden?: boolean
}>()

const emit = defineEmits<{
	/** Show the level at the path, null for the *Library*. */
	open: [path: string | null]
	/** Cull the level with the switch's scope. */
	cull: []
	'update:includeSubfolders': [on: boolean]
}>()

const PHONE_QUERY = '(max-width: 520px)'
const phone = useMediaQuery(PHONE_QUERY)
const crumbs = computed(() => (props.level === null ? [] : breadcrumb(props.level.root, props.level.path, phone.value ? 'phone' : 'wide')))
const up = computed(() => upLevel(props.tree, props.level))
/** A level below the start or a root is named by its folder; the others keep the progress title. */
const folder = computed(() => (props.level !== null && !props.atStart && props.level.path !== props.level.root ? props.level : null))
const title = computed(() => folder.value?.name ?? progressTitle(props.root))
const large = computed(() => props.level !== null && !props.loading && isLargeSubtree(scopeSums(props.level, true)))
const cullable = computed(() => props.level !== null && !props.loading && scopeSums(props.level, props.includeSubfolders).photos > 0)

/** Why the level cannot be culled; null when it can. */
const cullBlocked = computed(() => {
	if (cullable.value) {
		return null
	}
	return props.loading ? t('honeycomb', 'Still loading') : t('honeycomb', 'No photos in this folder')
})

/** The switch *Include subfolders*: in the top row on a desktop, below the sticky top on a phone. */
function SubfoldersSwitch() {
	return h(NcCheckboxRadioSwitch, {
		class: 'folder-level-header__subfolders',
		type: 'switch',
		...tip(t('honeycomb', 'Include subfolders')),
		modelValue: props.includeSubfolders,
		'onUpdate:modelValue': (on: boolean) => emit('update:includeSubfolders', on),
	}, () => t('honeycomb', 'Include subfolders'))
}
</script>

<template>
	<div class="folder-level-header" :class="{ 'folder-level-header--hidden': props.hidden }" :inert="props.hidden">
		<div class="page-title-row folder-level-header__nav">
			<NcButton
				class="folder-level-header__up"
				variant="tertiary"
				:aria-label="t('honeycomb', 'Up')"
				v-bind="blockedTip(t('honeycomb', 'Up'), up === undefined ? t('honeycomb', 'This is the top level') : null)"
				@click="emit('open', up ?? null)">
				<template #icon>
					<AppIcon :name="phone ? 'back' : 'up'" />
				</template>
			</NcButton>
			<FolderBreadcrumb
				class="folder-level-header__crumbs"
				:crumbs="crumbs"
				:library="props.tree.length > 1"
				@open="emit('open', $event)" />
			<SubfoldersSwitch v-if="!phone" />
		</div>
		<PageTitleRow class="folder-level-header__title">
			<span :translate="folder !== null || props.root !== null ? 'no' : undefined">{{ title }}</span>
			<template #meta>
				{{ props.meta }}<template v-if="large">
					· {{ largeSubtreeText() }}
				</template>
			</template>
			<template v-if="props.level !== null" #actions>
				<NcButton variant="primary" v-bind="blockedTip(t('honeycomb', 'Cull this folder'), cullBlocked)" @click="emit('cull')">
					{{ t('honeycomb', 'Cull this folder') }}
				</NcButton>
			</template>
		</PageTitleRow>
	</div>
	<SubfoldersSwitch v-if="phone" class="folder-level-header__below" />
</template>

<style scoped>
.folder-level-header {
	position: sticky;
	z-index: 1;
	top: 0;
	border-bottom: 1px solid var(--color-border);
	background: var(--color-main-background);
	transition: transform var(--animation-quick) ease;
}

/* The header keeps its place in the flow, so the list under it does not move. */
.folder-level-header--hidden {
	transform: translateY(-100%);
}

@media (prefers-reduced-motion: reduce) {
	.folder-level-header {
		transition: none;
	}
}

.folder-level-header__nav {
	justify-content: flex-start;
	flex-wrap: nowrap;
}

/* A zero basis keeps the breadcrumb in its own box on one line beside Up. */
.folder-level-header__crumbs {
	flex: 1 1 0;
	min-width: 0;
}

/* A narrow row moves *Cull this folder* below the name instead of breaking the name mid-word. */
.folder-level-header__title {
	flex-wrap: wrap;
}

.folder-level-header__title :deep(.page-title-row__title) {
	overflow-wrap: break-word;
}

.folder-level-header__below {
	width: min(960px, 100%);
	margin-inline: auto;
	padding-inline: calc(4 * var(--default-grid-baseline));
	box-sizing: border-box;
}

.folder-level-header__title :deep(.page-title-row__meta) {
	min-width: 0;
	overflow-wrap: anywhere;
}

/* A phone stacks name, meta and a full-width *Cull this folder* in the page's column. */
@media (max-width: 520px) {
	.folder-level-header__up {
		min-width: 44px;
		min-height: 44px;
	}

	.folder-level-header__title {
		padding-block: calc(2 * var(--default-grid-baseline));
		row-gap: var(--default-grid-baseline);
	}

	.folder-level-header__title :deep(.page-title-row__title),
	.folder-level-header__title :deep(.page-title-row__meta),
	.folder-level-header__title :deep(.page-title-row__actions) {
		flex: 1 1 100%;
	}

	.folder-level-header__title :deep(.page-title-row__actions .button-vue) {
		flex: 1;
		min-height: 44px;
	}
}
</style>
